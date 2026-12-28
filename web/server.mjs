import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import Stripe from "stripe";

import { runEvidenceGate, validateGateInput } from "./lib/gate.mjs";
import { loadVerifiedEvalResults } from "./lib/evalData.mjs";
import { getMetricsSnapshot, isInternalRequest, recordEvent } from "./lib/metrics.mjs";
import { checkAndConsumeFreeQuota } from "./lib/ratelimit.mjs";
import {
  applySubscriptionLifecycleUpdate,
  CURRENT_DPA_VERSION,
  CURRENT_TERMS_VERSION,
  initializeProStore,
  provisionWorkspaceForSession,
  recordProUsage,
  refundProUsage,
  subscriptionPeriod,
  verifyProToken,
} from "./lib/proStore.mjs";
import { renderHomePage } from "./views/home.mjs";
import {
  renderHallucinationApiPage,
  renderLangchainPage,
  renderPatronusLynxPage,
  renderVsBedrockPage,
} from "./views/seoPages.mjs";
import { renderCheckoutCancelPage, renderCheckoutSuccessPage, renderProPage } from "./views/proPage.mjs";
import { renderImpressumPage, renderPrivacyPage, renderTermsPage } from "./views/legalPages.mjs";
import { renderLayout, SITE_ORIGIN } from "./views/layout.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STARTED_AT = new Date().toISOString();
const STYLES_CSS = fs.readFileSync(path.join(__dirname, "views/styles.css"), "utf8");
const CLIENT_JS = fs.readFileSync(path.join(__dirname, "views/client.js"), "utf8");
const OG_CARD_PATH = path.join(__dirname, "assets/og-card.png");
const OG_CARD_PNG = fs.existsSync(OG_CARD_PATH) ? fs.readFileSync(OG_CARD_PATH) : null;

function checkoutPaid(session) {
  return session.status === "complete" && ["paid", "no_payment_required"].includes(session.payment_status);
}

export function createApp(options = {}) {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  const dmApiKey = options.dmApiKey ?? process.env.DM_EU_TEE_API_KEY ?? "";
  const stripeSecretKey = options.stripeSecretKey ?? process.env.STRIPE_SECRET_KEY ?? "";
  const stripeWebhookSecret = options.stripeWebhookSecret ?? process.env.STRIPE_WEBHOOK_SECRET ?? "";
  const stripePriceId = options.stripePriceId ?? process.env.STRIPE_PRO_PRICE_ID ?? "price_1Urc1yCozVR51OgaBnEfP8fw";
  const internalMetricsToken = options.internalMetricsToken ?? process.env.INTERNAL_METRICS_TOKEN ?? "";
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;

  const stripe = options.stripeClient ?? (stripeSecretKey ? new Stripe(stripeSecretKey) : null);
  const evalData = options.evalData !== undefined ? options.evalData : loadVerifiedEvalResults();

  // Security headers
  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'self'; form-action 'self' https://checkout.stripe.com"
    );
    next();
  });

  // Stripe Webhook (raw body required for signature verification)
  app.post("/api/stripe/webhook", express.raw({ type: "application/json", limit: "128kb" }), async (req, res) => {
    if (!stripe || !stripeWebhookSecret) {
      return res.status(503).json({ error: "Stripe webhook secret not configured." });
    }
    const sig = req.headers["stripe-signature"];
    let event;
    try {
      event = stripe.webhooks.constructEvent(req.body, sig, stripeWebhookSecret);
    } catch {
      return res.status(400).json({ error: "Invalid Stripe webhook signature." });
    }

    try {
      if (event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
        const sub = event.data.object;
        await applySubscriptionLifecycleUpdate({
          subscriptionId: sub.id,
          status: sub.status,
          eventCreated: event.created,
          ...subscriptionPeriod(sub),
        });
      } else if (["checkout.session.completed", "checkout.session.async_payment_succeeded"].includes(event.type)) {
        const session = event.data.object;
        if (session?.metadata?.app === "dm-rag-evidence" && checkoutPaid(session) && session.subscription) {
          const subId = typeof session.subscription === "string" ? session.subscription : session.subscription.id;
          const sub = await stripe.subscriptions.retrieve(subId);
          const customerId = typeof session.customer === "string" ? session.customer : session.customer?.id;
          const termsVersion = session.metadata?.terms_version || CURRENT_TERMS_VERSION;
          const dpaVersion = session.metadata?.dpa_version || CURRENT_DPA_VERSION;
          const termsAcceptedAt = session.metadata?.terms_accepted_utc || new Date().toISOString();
          if (customerId && stripe?.customers?.update) {
            try {
              await stripe.customers.update(customerId, {
                metadata: {
                  rag_gate_terms_version: termsVersion,
                  rag_gate_dpa_version: dpaVersion,
                  rag_gate_terms_accepted_utc: termsAcceptedAt,
                },
              });
            } catch {
              // non-fatal best-effort metadata sync
            }
          }
          const email = session.customer_details?.email || "";
          await provisionWorkspaceForSession({
            sessionId: session.id,
            customerId,
            subscriptionId: subId,
            emailDomain: email.includes("@") ? email.split("@")[1] : null,
            ...subscriptionPeriod(sub),
            subscriptionStatus: sub.status,
            termsVersion,
            dpaVersion,
            termsAcceptedAt,
            deferReveal: true,
          });
        }
      }
      return res.json({ received: true });
    } catch {
      return res.status(500).json({ error: "Webhook handler error." });
    }
  });

  app.use(express.json({ limit: "64kb" }));

  // Static assets
  app.get("/assets/styles.css", (_req, res) => {
    res.type("text/css; charset=utf-8").set("Cache-Control", "public, max-age=3600").send(STYLES_CSS);
  });
  app.get("/assets/client.js", (_req, res) => {
    res.type("application/javascript; charset=utf-8").set("Cache-Control", "public, max-age=3600").send(CLIENT_JS);
  });
  app.get("/assets/og-card.png", (_req, res) => {
    if (!OG_CARD_PNG) return res.status(404).end();
    res.type("image/png").set("Cache-Control", "public, max-age=86400").send(OG_CARD_PNG);
  });

  // Health & SEO endpoints
  app.get("/healthz", (_req, res) => {
    res.json({
      status: "ok",
      service: "dm-rag-evidence-gate",
      model: "reax-1.5",
      tier: "eu",
      tee_key_configured: Boolean(dmApiKey),
      stripe_configured: Boolean(stripe),
      stripe_webhook_configured: Boolean(stripeWebhookSecret),
      pro_storage: process.env.DATABASE_URL ? "postgres" : "unconfigured",
      eval_loaded: Boolean(evalData),
      started_at: STARTED_AT,
    });
  });

  app.get("/robots.txt", (_req, res) => {
    res
      .type("text/plain; charset=utf-8")
      .send(
        `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /checkout/\nDisallow: /internal/\n\nSitemap: ${SITE_ORIGIN}/sitemap.xml\n`
      );
  });

  app.get("/sitemap.xml", (_req, res) => {
    const today = new Date().toISOString().slice(0, 10);
    const urls = [
      { path: "/", priority: "1.0" },
      { path: "/patronus-lynx-alternative", priority: "0.9" },
      { path: "/rag-hallucination-check-api", priority: "0.9" },
      { path: "/vs-aws-bedrock-groundedness", priority: "0.9" },
      { path: "/langchain-citation-gate", priority: "0.9" },
      { path: "/pro", priority: "0.8" },
      { path: "/impressum", priority: "0.3" },
      { path: "/privacy", priority: "0.3" },
      { path: "/terms", priority: "0.3" },
    ];
    const xml =
      `<?xml version="1.0" encoding="UTF-8"?>\n` +
      `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
      urls
        .map(
          (u) =>
            `  <url><loc>${SITE_ORIGIN}${u.path}</loc><lastmod>${today}</lastmod><priority>${u.priority}</priority></url>`
        )
        .join("\n") +
      `\n</urlset>\n`;
    res.type("application/xml; charset=utf-8").send(xml);
  });

  // SSR Pages
  app.get("/", (req, res) => {
    recordEvent("page_views", { route: "/", internal: isInternalRequest(req) });
    res.type("text/html; charset=utf-8").send(renderHomePage(evalData));
  });

  app.get("/patronus-lynx-alternative", (req, res) => {
    recordEvent("seo_page_views", { route: "/patronus-lynx-alternative", internal: isInternalRequest(req) });
    res.type("text/html; charset=utf-8").send(renderPatronusLynxPage(evalData));
  });

  app.get("/rag-hallucination-check-api", (req, res) => {
    recordEvent("seo_page_views", { route: "/rag-hallucination-check-api", internal: isInternalRequest(req) });
    res.type("text/html; charset=utf-8").send(renderHallucinationApiPage(evalData));
  });

  app.get("/vs-aws-bedrock-groundedness", (req, res) => {
    recordEvent("seo_page_views", { route: "/vs-aws-bedrock-groundedness", internal: isInternalRequest(req) });
    res.type("text/html; charset=utf-8").send(renderVsBedrockPage(evalData));
  });

  app.get("/langchain-citation-gate", (req, res) => {
    recordEvent("seo_page_views", { route: "/langchain-citation-gate", internal: isInternalRequest(req) });
    res.type("text/html; charset=utf-8").send(renderLangchainPage());
  });

  app.get("/pro", (req, res) => {
    recordEvent("page_views", { route: "/pro", internal: isInternalRequest(req) });
    res.type("text/html; charset=utf-8").send(renderProPage(evalData));
  });

  app.get("/impressum", (_req, res) => {
    res.type("text/html; charset=utf-8").send(renderImpressumPage());
  });
  app.get("/privacy", (_req, res) => {
    res.type("text/html; charset=utf-8").send(renderPrivacyPage());
  });
  app.get("/terms", (_req, res) => {
    res.type("text/html; charset=utf-8").send(renderTermsPage());
  });

  // Live Verification API (Free 20/day or BYOK)
  app.post("/api/check", async (req, res) => {
    const internal = isInternalRequest(req);
    const byokKey = String(req.headers["x-dm-api-key"] || "").trim();
    const useKey = byokKey || dmApiKey;
    const { passages, answer, support_threshold, contradiction_threshold, preset_id } = req.body || {};

    // Validate input BEFORE consuming free verification quota
    try {
      validateGateInput({ passages, answer });
    } catch (err) {
      return res.status(Number(err.status) || 400).json({
        error: err.message || "Invalid input.",
        code: err.code || "invalid_input",
      });
    }

    if (!byokKey) {
      const quota = checkAndConsumeFreeQuota(req);
      res.setHeader("X-RateLimit-Limit", String(quota.limit));
      res.setHeader("X-RateLimit-Remaining", String(quota.remaining));
      if (!quota.allowed) {
        res.setHeader("Retry-After", "3600");
        return res.status(429).json({
          error:
            "Daily free limit reached (20 checks/day). Supply your own Decision Models API key (BYOK) or upgrade to Hosted Pro (€49/mo for 50,000 checks/billing month).",
          code: "free_quota_exceeded",
          reset_utc: quota.resetUtc,
        });
      }
    }

    try {
      const result = await runEvidenceGate({
        passages,
        answer,
        apiKey: useKey,
        supportThreshold: support_threshold,
        contradictionThreshold: contradiction_threshold,
        fetchImpl,
      });

      recordEvent("demo_runs", { internal });
      if (byokKey) recordEvent("byok_runs", { internal });
      else if (preset_id && preset_id !== "custom") recordEvent("preset_runs", { internal });
      else recordEvent("custom_runs", { internal });

      return res.json(result);
    } catch (err) {
      const status = Number(err.status) || 500;
      return res.status(status).json({
        error: err.message || "Verification failed.",
        code: err.code || "verification_error",
      });
    }
  });

  // Hosted Pro Authenticated API (reconciles Stripe subscription status & billing-period quota)
  function sendProFailure(res, verified) {
    const message = {
      subscription_inactive: "Pro workspace subscription is no longer active. Renew via https://evidence.decisionmodels.io/pro.",
      monthly_quota_exceeded: "Billing-period Pro workspace quota (50,000 checks) exceeded. Contact info@decisionmodels.io to raise your cap.",
      subscription_sync_unavailable: "Unable to verify subscription state right now. Please retry shortly.",
    };
    return res.status(verified.status).json({ error: message[verified.reason], code: verified.reason });
  }

  app.post("/api/pro/check", async (req, res) => {
    const auth = String(req.headers.authorization || "");
    const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
    let verified;
    try {
      verified = await verifyProToken(token, { stripe });
    } catch {
      return res.status(503).json({ error: "Pro workspace temporarily unavailable." });
    }
    if (!verified) return res.status(401).json({ error: "Invalid or missing Pro API bearer token." });
    if (!verified.ok) return sendProFailure(res, verified);

    const { passages, answer, support_threshold, contradiction_threshold } = req.body || {};
    try {
      validateGateInput({ passages, answer });
    } catch (err) {
      return res.status(Number(err.status) || 400).json({ error: err.message, code: err.code || "invalid_input" });
    }

    let usage;
    try {
      usage = await recordProUsage(verified.workspace);
    } catch {
      return res.status(503).json({ error: "Pro workspace temporarily unavailable." });
    }
    if (!usage.ok) return sendProFailure(res, usage);
    const workspace = usage.workspace;

    let result;
    try {
      result = await runEvidenceGate({
        passages,
        answer,
        apiKey: dmApiKey,
        supportThreshold: support_threshold,
        contradictionThreshold: contradiction_threshold,
        fetchImpl,
      });
    } catch (err) {
      try {
        await refundProUsage(workspace);
      } catch {
        console.error("Could not restore a Pro workspace quota reservation");
      }
      return res.status(Number(err.status) || 500).json({ error: err.message || "Verification failed." });
    }
    res.setHeader(
      "X-Workspace-Quota-Remaining",
      String(Math.max(0, workspace.monthly_quota - workspace.used_in_period))
    );
    if (workspace.period_end) {
      res.setHeader("X-Workspace-Period-End", new Date(workspace.period_end * 1000).toISOString());
    }
    return res.json(result);
  });

  // Stripe Checkout Session (Hosted Pro €49/mo net)
  app.post("/api/checkout", async (req, res) => {
    if (!stripe) {
      return res.status(503).json({ error: "Stripe Checkout is not configured on this instance." });
    }
    const { terms_accepted, source_path } = req.body || {};
    if (!terms_accepted) {
      return res
        .status(400)
        .json({ error: "Please accept the B2B Terms (RAG-GATE-1.0) and GDPR DPA (DM-DPA-1.4) before starting checkout." });
    }
    const acceptedUtc = new Date().toISOString();
    try {
      const session = await stripe.checkout.sessions.create({
        mode: "subscription",
        // In the absence of a live event destination, fulfill on the synchronous card return.
        payment_method_types: ["card"],
        line_items: [{ price: stripePriceId, quantity: 1 }],
        automatic_tax: { enabled: true },
        tax_id_collection: { enabled: true },
        billing_address_collection: "required",
        allow_promotion_codes: true,
        success_url: `${SITE_ORIGIN}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${SITE_ORIGIN}/checkout/cancel`,
        metadata: {
          app: "dm-rag-evidence",
          terms_version: CURRENT_TERMS_VERSION,
          dpa_version: CURRENT_DPA_VERSION,
          terms_accepted_utc: acceptedUtc,
          source_path: String(source_path || "/").slice(0, 80),
        },
        subscription_data: {
          metadata: {
            app: "dm-rag-evidence",
            plan: "pro_50k",
            terms_version: CURRENT_TERMS_VERSION,
            dpa_version: CURRENT_DPA_VERSION,
            terms_accepted_utc: acceptedUtc,
          },
        },
      });
      return res.json({ url: session.url, session_id: session.id });
    } catch (err) {
      return res.status(502).json({ error: `Stripe Checkout initialization failed: ${err.message}` });
    }
  });

  app.get("/checkout/success", async (req, res) => {
    res.set("Cache-Control", "no-store");
    res.set("Referrer-Policy", "no-referrer");
    const sessionId = String(req.query.session_id || "").trim();
    if (!stripe || !sessionId.startsWith("cs_")) {
      return res.status(400).send(
        renderCheckoutSuccessPage({
          ok: false,
          error: "Missing or invalid Stripe Checkout session ID.",
        })
      );
    }
    try {
      const session = await stripe.checkout.sessions.retrieve(sessionId, { expand: ["subscription"] });
      if (session.metadata?.app !== "dm-rag-evidence" || session.mode !== "subscription" ||
          !session.subscription || !checkoutPaid(session)) {
        const pending = session.metadata?.app === "dm-rag-evidence" &&
          session.status === "complete" && session.payment_status === "unpaid";
        return res.status(pending ? 202 : 402).send(
          renderCheckoutSuccessPage({
            ok: false,
            error: pending
              ? "Stripe is processing your payment. Return to this page after Stripe confirms it to activate your workspace."
              : "Stripe has not confirmed an eligible payment for this workspace.",
          })
        );
      }
      const subObj = typeof session.subscription === "object" && session.subscription ? session.subscription : null;
      const subId = subObj ? subObj.id : typeof session.subscription === "string" ? session.subscription : null;
      const customerId = typeof session.customer === "string" ? session.customer : session.customer?.id;
      const termsVersion = session.metadata?.terms_version || CURRENT_TERMS_VERSION;
      const dpaVersion = session.metadata?.dpa_version || CURRENT_DPA_VERSION;
      const termsAcceptedAt = session.metadata?.terms_accepted_utc || new Date().toISOString();
      if (customerId && stripe?.customers?.update) {
        try {
          await stripe.customers.update(customerId, {
            metadata: {
              rag_gate_terms_version: termsVersion,
              rag_gate_dpa_version: dpaVersion,
              rag_gate_terms_accepted_utc: termsAcceptedAt,
            },
          });
        } catch {
          // non-fatal best-effort metadata sync
        }
      }
      const email = session.customer_details?.email || "";
      const emailDomain = email.includes("@") ? email.split("@")[1] : null;
      const prov = await provisionWorkspaceForSession({
        sessionId: session.id,
        customerId,
        subscriptionId: subId,
        emailDomain,
        ...subscriptionPeriod(subObj || {}),
        subscriptionStatus: subObj?.status || "active",
        termsVersion,
        dpaVersion,
        termsAcceptedAt,
      });
      if (!prov.existing) {
        recordEvent("checkouts_completed", { internal: isInternalRequest(req) });
      }
      return res.send(
        renderCheckoutSuccessPage({
          ok: true,
          workspace: prov.workspace,
          rawToken: prov.raw_token || null,
        })
      );
    } catch {
      return res.status(502).send(
        renderCheckoutSuccessPage({
          ok: false,
          error: "Could not retrieve Stripe session. Please retry or contact info@decisionmodels.io.",
        })
      );
    }
  });

  app.get("/checkout/cancel", (_req, res) => {
    res.type("text/html; charset=utf-8").send(renderCheckoutCancelPage());
  });

  // Consent-free aggregate funnel tracking
  const ALLOWED_TRACK_EVENTS = new Set(["snippet_copies", "checkout_clicks"]);
  app.post("/api/track", (req, res) => {
    const ev = String(req.body?.event || "");
    if (ALLOWED_TRACK_EVENTS.has(ev)) {
      recordEvent(ev, { internal: isInternalRequest(req) });
    }
    res.status(204).end();
  });

  // Protected internal metrics
  app.get("/internal/metrics", (req, res) => {
    if (!internalMetricsToken) return res.status(404).end();
    const provided = String(req.headers["x-internal-token"] || req.query.token || "");
    const a = Buffer.from(provided);
    const b = Buffer.from(internalMetricsToken);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return res.status(401).json({ error: "Unauthorized" });
    }
    return res.json(getMetricsSnapshot());
  });

  // 404
  app.use((_req, res) => {
    res.status(404).type("text/html; charset=utf-8").send(
      renderLayout({
        title: "Page Not Found — RAG Evidence Gate",
        description: "Requested page was not found.",
        canonicalPath: "/",
        bodyHtml: `<section class="section"><div class="container prose"><h1>404 — Page not found</h1><p>Return to the <a href="/">RAG Evidence &amp; Citation Gate live checker</a>.</p></div></section>`,
      })
    );
  });

  return app;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3000);
  if (process.env.NODE_ENV === "production" || process.env.DATABASE_URL) {
    try {
      await initializeProStore();
    } catch {
      console.error("Could not initialize the Pro workspace database");
      process.exit(1);
    }
  }
  const app = createApp();
  app.listen(port, "0.0.0.0", () => {
    console.log(`dm-rag-evidence-gate listening on :${port}`);
  });
}
