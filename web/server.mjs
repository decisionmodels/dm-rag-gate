import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import Stripe from "stripe";

import { runEvidenceGate } from "./lib/gate.mjs";
import { loadVerifiedEvalResults } from "./lib/evalData.mjs";
import { getMetricsSnapshot, isInternalRequest, recordEvent } from "./lib/metrics.mjs";
import { checkAndConsumeFreeQuota } from "./lib/ratelimit.mjs";
import { provisionWorkspaceForSession, verifyProToken } from "./lib/proStore.mjs";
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

export function createApp(options = {}) {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  const dmApiKey = options.dmApiKey ?? process.env.DM_EU_TEE_API_KEY ?? "";
  const stripeSecretKey = options.stripeSecretKey ?? process.env.STRIPE_SECRET_KEY ?? "";
  const stripePriceId = options.stripePriceId ?? process.env.STRIPE_PRO_PRICE_ID ?? "price_1Urc1yCozVR51OgaBnEfP8fw";
  const internalMetricsToken = options.internalMetricsToken ?? process.env.INTERNAL_METRICS_TOKEN ?? "";
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;

  const stripe = stripeSecretKey ? new Stripe(stripeSecretKey) : null;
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

  app.use(express.json({ limit: "64kb" }));

  // Static assets
  app.get("/assets/styles.css", (_req, res) => {
    res.type("text/css; charset=utf-8").set("Cache-Control", "public, max-age=3600").send(STYLES_CSS);
  });
  app.get("/assets/client.js", (_req, res) => {
    res.type("application/javascript; charset=utf-8").set("Cache-Control", "public, max-age=3600").send(CLIENT_JS);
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

    if (!byokKey) {
      const quota = checkAndConsumeFreeQuota(req);
      res.setHeader("X-RateLimit-Limit", String(quota.limit));
      res.setHeader("X-RateLimit-Remaining", String(quota.remaining));
      if (!quota.allowed) {
        res.setHeader("Retry-After", "3600");
        return res.status(429).json({
          error:
            "Daily free limit reached (20 checks/day). Supply your own Decision Models API key (BYOK) or upgrade to Hosted Pro (€49/mo for 50,000 checks).",
          code: "free_quota_exceeded",
          reset_utc: quota.resetUtc,
        });
      }
    }

    try {
      const { passages, answer, support_threshold, contradiction_threshold, preset_id } = req.body || {};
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

  // Hosted Pro Authenticated API
  app.post("/api/pro/check", async (req, res) => {
    const auth = String(req.headers.authorization || "");
    const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
    const verified = verifyProToken(token);
    if (!verified) {
      return res.status(401).json({ error: "Invalid or missing Pro API bearer token." });
    }
    if (!verified.ok) {
      return res.status(429).json({
        error: "Monthly Pro workspace quota (50,000 checks) exceeded. Contact info@decisionmodels.io to raise your cap.",
      });
    }
    try {
      const { passages, answer, support_threshold, contradiction_threshold } = req.body || {};
      const result = await runEvidenceGate({
        passages,
        answer,
        apiKey: dmApiKey,
        supportThreshold: support_threshold,
        contradictionThreshold: contradiction_threshold,
        fetchImpl,
      });
      res.setHeader(
        "X-Workspace-Quota-Remaining",
        String(Math.max(0, verified.workspace.monthly_quota - verified.workspace.used_this_month))
      );
      return res.json(result);
    } catch (err) {
      return res.status(Number(err.status) || 500).json({ error: err.message || "Verification failed." });
    }
  });

  // Stripe Checkout Session (Hosted Pro €49/mo net)
  app.post("/api/checkout", async (req, res) => {
    if (!stripe) {
      return res.status(503).json({ error: "Stripe Checkout is not configured on this instance." });
    }
    const { terms_accepted, source_path } = req.body || {};
    if (!terms_accepted) {
      return res.status(400).json({ error: "Please accept the B2B Terms and GDPR DPA/AVV before starting checkout." });
    }
    try {
      const session = await stripe.checkout.sessions.create({
        mode: "subscription",
        line_items: [{ price: stripePriceId, quantity: 1 }],
        automatic_tax: { enabled: true },
        tax_id_collection: { enabled: true },
        billing_address_collection: "required",
        allow_promotion_codes: true,
        success_url: `${SITE_ORIGIN}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${SITE_ORIGIN}/checkout/cancel`,
        metadata: {
          app: "dm-rag-evidence",
          terms_accepted_utc: new Date().toISOString(),
          source_path: String(source_path || "/").slice(0, 80),
        },
        subscription_data: {
          metadata: { app: "dm-rag-evidence", plan: "pro_50k" },
        },
      });
      return res.json({ url: session.url, session_id: session.id });
    } catch (err) {
      return res.status(502).json({ error: `Stripe Checkout initialization failed: ${err.message}` });
    }
  });

  app.get("/checkout/success", async (req, res) => {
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
      const session = await stripe.checkout.sessions.retrieve(sessionId);
      if (session.payment_status !== "paid" && session.status !== "complete") {
        return res.status(402).send(
          renderCheckoutSuccessPage({
            ok: false,
            error: `Checkout session status is '${session.status}' (payment: '${session.payment_status}').`,
          })
        );
      }
      const email = session.customer_details?.email || "";
      const emailDomain = email.includes("@") ? email.split("@")[1] : null;
      const prov = provisionWorkspaceForSession({
        sessionId: session.id,
        customerId: typeof session.customer === "string" ? session.customer : session.customer?.id,
        subscriptionId: typeof session.subscription === "string" ? session.subscription : session.subscription?.id,
        emailDomain,
      });
      if (!prov.existing) {
        recordEvent("checkouts_completed", { internal: isInternalRequest(req) });
      }
      return res.send(
        renderCheckoutSuccessPage({
          ok: true,
          workspace: prov.workspace,
          rawToken: prov.raw_token || null,
          existing: prov.existing,
        })
      );
    } catch (err) {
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
        title: "Page Not Found — RAG Evidence & Citation Gate",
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
  const app = createApp();
  app.listen(port, "0.0.0.0", () => {
    console.log(`dm-rag-evidence-gate listening on :${port}`);
  });
}
