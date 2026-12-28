import { escapeHtml, renderLayout, SITE_ORIGIN } from "./layout.mjs";

export function renderProPage(evalData) {
  const casesPreview = evalData?.cases ? evalData.cases.slice(0, 8) : [];
  const tableRows = casesPreview
    .map(
      (c) => `
      <tr>
        <td><code>${escapeHtml(c.id)}</code></td>
        <td>${escapeHtml(c.domain)} (${escapeHtml(c.lang.toUpperCase())})</td>
        <td><span class="claim-tag ${c.expected === "supported" ? "tag-supported" : c.expected === "contradicted" ? "tag-contradicted" : "tag-unsupported"}">${escapeHtml(c.expected)}</span></td>
        <td><code>${escapeHtml(c.decision)}</code></td>
        <td><code>${(c.min_supported_prob * 100).toFixed(0)}%</code></td>
        <td><code>${c.latency_ms} ms</code></td>
      </tr>`
    )
    .join("");

  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: "RAG Evidence & Citation Gate — Hosted Pro Workspace",
      applicationCategory: "DeveloperApplication",
      operatingSystem: "Web",
      url: `${SITE_ORIGIN}/pro`,
      description:
        "Hosted EU-TEE RAG citation verification workspace with 50,000 monthly checks on reax-1.5, per-request threshold tuning, reproducible 50-case regression evals, and GDPR Art. 28 DPA.",
      offers: {
        "@type": "Offer",
        name: "Hosted Pro Workspace (50,000 checks / billing month)",
        price: "49",
        priceCurrency: "EUR",
      },
    },
  ];

  const bodyHtml = `
    <section class="section">
      <div class="container">
        <div class="eyebrow-row">
          <span class="pill pill-blue">Hosted Pro Workspace</span>
          <span class="pill pill-green">50,000 EU-TEE Checks / Billing Month</span>
        </div>
        <h1 style="font-size:clamp(26px,3.6vw,40px);margin:0 0 12px;letter-spacing:-0.03em;">Ship a Production RAG Citation Gate in 5 Minutes</h1>
        <p style="font-size:16px;color:var(--ink-muted);max-width:740px;margin:0 0 24px;">
          Get an instant hosted REST endpoint backed by attested EU-TEE <code>reax-1.5</code>, per-request threshold controls, deterministic quote/URL verification, 50-case regression evals, and GDPR Art. 28 DPA/AVV — for <strong>€49/month net</strong>.
        </p>

        <div class="cards-grid" style="margin-bottom:28px;">
          <div class="price-card is-featured">
            <div>
              <span class="pill pill-blue">Hosted Pro Workspace</span>
              <div class="price-tag">€49 <small>/ month net (excl. VAT)</small></div>
              <ul class="feature-list">
                <li><strong>50,000 hosted EU-TEE checks / billing month</strong> (aligned to your Stripe billing period; up to 12 sentences/check)</li>
                <li>Instant Pro API bearer token issued on checkout confirmation (<code>POST /api/pro/check</code>)</li>
                <li>Per-request <code>support_threshold</code> &amp; <code>contradiction_threshold</code> tuning</li>
                <li>Zero content retention (prompts/passages never logged or trained on)</li>
                <li>GDPR Art. 28 DPA/AVV (<code>DM-DPA-1.4</code>) &amp; B2B Stripe VAT invoice · cancel anytime</li>
              </ul>
              <label class="consent-box" for="pro-page-consent">
                <input type="checkbox" id="pro-page-consent">
                <span>B2B order: I accept the <a href="/terms" target="_blank">RAG Gate Terms (<code>RAG-GATE-1.0</code>)</a> and <a href="https://decisionmodels.io/legal/dpa" target="_blank" rel="noopener">Decision Models GDPR DPA (<code>DM-DPA-1.4</code>)</a>. Version &amp; timestamp are stored with your Stripe subscription.</span>
              </label>
              <div id="pro-page-consent-error" style="display:none;color:var(--red);font-size:12px;margin-bottom:8px;">Please accept the Terms &amp; DPA checkbox before proceeding to Stripe Checkout.</div>
            </div>
            <button type="button" class="btn btn-accent btn-lg" data-checkout-btn data-consent-checkbox="pro-page-consent">Start Pro via Stripe Checkout — €49/mo →</button>
          </div>

          <div class="info-card">
            <h2>What you get immediately after checkout</h2>
            <p>No sales call, no waiting for manual approval. As soon as Stripe confirms payment, you land directly on your workspace activation page with your live <code>rg_pro_...</code> bearer token. Access tracks your active Stripe subscription status and resets your 50,000-check allowance at each Stripe billing cycle.</p>
            <pre style="background:#0f172a;color:#e2e8f0;padding:12px;border-radius:8px;font-size:12px;overflow-x:auto;"><code>curl -sS https://evidence.decisionmodels.io/api/pro/check \\
  -H "Authorization: Bearer rg_pro_YOUR_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{
    "passages": ["Your retrieved chunk..."],
    "answer": "Your drafted RAG answer...",
    "support_threshold": 0.78,
    "contradiction_threshold": 0.30
  }'</code></pre>
            <p style="font-size:12.5px;color:var(--ink-muted);margin-top:10px;">Need &gt;50,000 checks/month or direct BYOK? Use our open-source <code>dm-rag-gate</code> SDK directly against <a href="https://decisionmodels.io" target="_blank" rel="noopener">api.decisionmodels.io</a> at $0.041 / 1M input tokens.</p>
          </div>
        </div>

        ${
          casesPreview.length > 0
            ? `
          <h2>Sample Rows from the 50-Case Regression Eval</h2>
          <p style="color:var(--ink-muted);font-size:14px;">Reproducible live <code>reax-1.5</code> EU-TEE eval results (support threshold ${evalData.thresholds.support_threshold}, measured ${escapeHtml(evalData.measured_at_utc.slice(0, 10))}).</p>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>Case ID</th><th>Domain</th><th>Ground Truth</th><th>Gate Decision</th><th>Min P(supported)</th><th>Latency</th></tr></thead>
              <tbody>${tableRows}</tbody>
            </table>
          </div>`
            : ""
        }
      </div>
    </section>
  `;

  return renderLayout({
    title: "Hosted Pro Workspace (€49/mo) — RAG Evidence Gate",
    description:
      "50,000 monthly EU-TEE RAG citation checks, threshold tuning, regression eval sets, zero-retention processing, and GDPR DPA for €49/month net.",
    canonicalPath: "/pro",
    jsonLd,
    activeNav: "pro",
    bodyHtml,
    extraScripts: `<script src="/assets/client.js?v=2" defer></script>`,
  });
}

export function renderCheckoutSuccessPage({ ok, error, workspace, rawToken }) {
  const bodyHtml = ok
    ? `
      <section class="section">
        <div class="container prose">
          <span class="pill pill-green">✓ Payment Confirmed · Pro Workspace Active</span>
          <h1 style="margin-top:12px;">Your RAG Evidence Gate Pro Workspace is live</h1>
          <p>Workspace ID: <code>${escapeHtml(workspace.workspace_id)}</code> · Quota: <strong>50,000 EU-TEE checks / billing month</strong>.</p>
          ${
            rawToken
              ? `
            <div class="info-card" style="border-color:var(--green-border);background:var(--green-bg);margin:16px 0;">
              <h2 style="margin-top:0;">Save your Pro API Bearer Token (shown once)</h2>
              <pre style="margin:8px 0;"><code>${escapeHtml(rawToken)}</code></pre>
              <p style="font-size:13px;margin:0;">Store this token securely in your secrets manager. For security, we only keep a SHA-256 hash on the server.</p>
            </div>`
              : `
            <div class="info-card" style="margin:16px 0;">
              <p style="margin:0;">This checkout session was already provisioned (token prefix <code>${escapeHtml(workspace.token_prefix)}…</code>). If you need a token rotation or missed the initial display, email <a href="mailto:info@decisionmodels.io">info@decisionmodels.io</a> with workspace ID <code>${escapeHtml(workspace.workspace_id)}</code>.</p>
            </div>`
          }
          <h2>Quickstart Request</h2>
          <pre><code>curl -sS https://evidence.decisionmodels.io/api/pro/check \\
  -H "Authorization: Bearer ${escapeHtml(rawToken || "rg_pro_YOUR_TOKEN")}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "passages": ["Pro costs EUR 49/mo net for 50,000 checks."],
    "answer": "Pro costs EUR 49/mo net and includes 50,000 checks.",
    "support_threshold": 0.72
  }'</code></pre>
          <p><a href="/" class="btn btn-outline btn-sm">← Back to RAG Evidence Gate</a></p>
        </div>
      </section>`
    : `
      <section class="section">
        <div class="container prose">
          <span class="pill pill-amber">Checkout Verification</span>
          <h1 style="margin-top:12px;">Could not verify checkout session</h1>
          <p>${escapeHtml(error || "Missing or incomplete Stripe Checkout session.")}</p>
          <p>If you completed payment, please contact <a href="mailto:info@decisionmodels.io">info@decisionmodels.io</a> with your Stripe receipt email and we will activate your token promptly.</p>
          <p><a href="/pro" class="btn btn-primary btn-sm">Return to Pro Plan →</a></p>
        </div>
      </section>`;

  return renderLayout({
    title: "Pro Workspace Activation — RAG Evidence & Citation Gate",
    description: "Activate your RAG Evidence & Citation Gate Pro Workspace API key.",
    canonicalPath: "/checkout/success",
    bodyHtml,
  });
}

export function renderCheckoutCancelPage() {
  const bodyHtml = `
    <section class="section">
      <div class="container prose">
        <span class="pill">Checkout Cancelled</span>
        <h1 style="margin-top:12px;">No charge was made</h1>
        <p>You can continue using the free EU-TEE online checker (20 checks/day without login, synthetic/redacted data) or test with your own Decision Models API key (BYOK) anytime.</p>
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:16px;">
          <a href="/#checker" class="btn btn-accent">Back to Free Checker</a>
          <a href="/pro" class="btn btn-outline">Review Pro Plan (€49/mo)</a>
        </div>
      </div>
    </section>
  `;
  return renderLayout({
    title: "Checkout Cancelled — RAG Evidence & Citation Gate",
    description: "Stripe Checkout was cancelled; no charge was made.",
    canonicalPath: "/checkout/cancel",
    bodyHtml,
  });
}
