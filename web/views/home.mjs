import { escapeHtml, renderLayout, SITE_ORIGIN } from "./layout.mjs";
import { PRESETS } from "../lib/presets.mjs";

export function renderHomePage(evalData) {
  const defaultPreset = PRESETS[0];

  const evalSummaryHtml = evalData
    ? `
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-val is-green">${evalData.ungrounded_caught}/${evalData.ungrounded_total}</div>
          <div class="kpi-label">Hallucinations Caught</div>
          <div class="kpi-sub">${(evalData.ungrounded_catch_rate * 100).toFixed(1)}% recall on ungrounded &amp; contradicted claims</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-val">${evalData.supported_passed}/${evalData.supported_total}</div>
          <div class="kpi-label">Supported Answers Passed</div>
          <div class="kpi-sub">${(evalData.supported_pass_rate * 100).toFixed(1)}% direct send rate on faithful answers</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-val">${evalData.latency_ms.p50} ms</div>
          <div class="kpi-label">Median EU-TEE Latency</div>
          <div class="kpi-sub">p95 ${evalData.latency_ms.p95} ms on attested <code>${escapeHtml(evalData.model)}</code></div>
        </div>
        <div class="kpi-card">
          <div class="kpi-val">$${Number(evalData.tokens.est_usd_per_1k_checks).toFixed(3)}</div>
          <div class="kpi-label">Cost per 1,000 Checks</div>
          <div class="kpi-sub">Avg ${Math.round(evalData.tokens.avg_input_tokens_per_check)} input tokens · output free</div>
        </div>
      </div>
      <p style="font-size:13.5px;color:var(--ink-muted);margin:0;">
        Measured live on <strong>${escapeHtml(evalData.measured_at_utc.slice(0, 10))}</strong> against 50 bilingual (EN/DE) SaaS billing, API docs, e-commerce policy, and GDPR cases (25 supported / 25 ungrounded) on attested EU-TEE <code>${escapeHtml(evalData.model)}</code> (support threshold ${evalData.thresholds.support_threshold}).
        Lexical overlap baseline on the exact same 50 cases: ${evalData.baseline_lexical.ungrounded_caught}/${evalData.ungrounded_total} caught, ${evalData.baseline_lexical.supported_passed}/${evalData.supported_total} passed (${(evalData.baseline_lexical.overall_accuracy * 100).toFixed(0)}% vs. <strong>${(evalData.overall_accuracy * 100).toFixed(0)}%</strong> with <code>reax-1.5</code>).
        <a href="https://github.com/decisionmodels/dm-rag-gate/tree/main/eval" target="_blank" rel="noopener">Reproduce the 50-case eval on GitHub →</a>
      </p>`
    : `<p style="font-size:14px;color:var(--ink-muted);">Reproducible 50-case bilingual RAG evaluation dataset available on <a href="https://github.com/decisionmodels/dm-rag-gate/tree/main/eval" target="_blank" rel="noopener">GitHub (decisionmodels/dm-rag-gate)</a>.</p>`;

  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: "RAG Evidence & Citation Gate by Decision Models",
      applicationCategory: "DeveloperApplication",
      operatingSystem: "Web, Linux, macOS, Windows",
      url: SITE_ORIGIN,
      description:
        "Verify RAG and customer-support bot answers sentence-by-sentence against retrieved source passages inside an attested EU Trusted Execution Environment (reax-1.5). Returns calibrated supported, contradicted, and unsupported probabilities plus send, regenerate, or escalate routing.",
      offers: [
        { "@type": "Offer", name: "Free Online Checker", price: "0", priceCurrency: "EUR" },
        { "@type": "Offer", name: "Hosted Pro Workspace (50,000 checks/mo)", price: "49", priceCurrency: "EUR" },
      ],
      provider: {
        "@type": "Organization",
        name: "Decision Models (productivity-boost.com Betriebs UG (haftungsbeschränkt) & Co. KG)",
        url: "https://decisionmodels.io",
      },
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: [
        {
          "@type": "Question",
          name: "How is RAG Evidence Gate different from an LLM-as-a-Judge?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Instead of generating slow, uncalibrated prose explanations with a frontier LLM, reax-1.5 is a dedicated typed-decision model running in an attested EU TEE that returns exact calibrated probabilities for supported, contradicted, and unsupported per sentence in milliseconds at USD 0.041 per million input tokens (output free).",
          },
        },
        {
          "@type": "Question",
          name: "Can I migrate from Patronus Lynx to RAG Evidence Gate?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Yes. Patronus AI retired its evaluation platform and Lynx product. RAG Evidence Gate provides drop-in Python and TypeScript SDKs plus a hosted EU-TEE REST endpoint with sentence-level groundedness probabilities and send/regenerate/escalate routing.",
          },
        },
        {
          "@type": "Question",
          name: "Are my passages or customer answers stored or used for training?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "No. Requests run on attested EU-TEE hardware (AMD SEV-SNP + NVIDIA Confidential Computing) with a zero-retention default. Request and response bodies are never written to application logs or used for model training, and a GDPR Art. 28 DPA/AVV is included.",
          },
        },
        {
          "@type": "Question",
          name: "Does RAG Evidence Gate certify whether a claim is true in the real world?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "No. It strictly verifies whether each claim in a drafted answer is supported by, contradicted by, or unsupported by the source passages you supply. If a source document itself is outdated, the gate cannot verify external world truth.",
          },
        },
      ],
    },
  ];

  const bodyHtml = `
    <section class="hero" id="checker">
      <div class="container">
        <div class="eyebrow-row">
          <span class="pill pill-green">● EU-TEE Attested · reax-1.5</span>
          <span class="pill pill-blue">Zero Retention · GDPR DPA</span>
          <span class="pill pill-amber">Patronus Lynx Replacement</span>
        </div>
        <h1>Stop RAG hallucinations before they reach customers.</h1>
        <p class="hero-sub">
          Verify every drafted support or documentation answer sentence-by-sentence against your retrieved source passages in milliseconds — calibrated <code>supported</code> / <code>contradicted</code> / <code>unsupported</code> probabilities and a direct <code>send</code> / <code>regenerate</code> / <code>escalate</code> gate.
        </p>
        <div class="anchor-strip">
          <span><strong>$0.041 / 1M</strong> input tokens EU-TEE (output free)</span>
          <span>vs. <strong>AWS Bedrock $0.10 / 1K</strong> &amp; <strong>Azure $0.38 / 1K</strong></span>
          <span><strong>20 free checks/day</strong> · no login required</span>
        </div>

        <div class="checker-card">
          <div class="checker-toolbar">
            <div class="preset-group">
              <span class="preset-label">Presets:</span>
              ${PRESETS.map(
                (p, idx) =>
                  `<button type="button" class="preset-btn${idx === 0 ? " is-selected" : ""}" data-preset-id="${escapeHtml(p.id)}" title="${escapeHtml(p.badge)}">${escapeHtml(p.label)}</button>`
              ).join("")}
            </div>
            <span class="quota-badge" id="quota-badge">20/20 free checks today · live EU-TEE</span>
          </div>

          <div class="checker-grid">
            <div class="checker-pane">
              <div class="field-head">
                <label for="passages-input">1. Retrieved Source Passages</label>
                <span class="field-hint">Separate chunks with <code>---</code></span>
              </div>
              <textarea id="passages-input" class="code-input" spellcheck="false">${escapeHtml(defaultPreset.passages)}</textarea>
            </div>
            <div class="checker-pane">
              <div class="field-head">
                <label for="answer-input">2. Drafted RAG / Bot Answer</label>
                <span class="field-hint">Checked sentence-by-sentence</span>
              </div>
              <textarea id="answer-input" class="code-input" spellcheck="false">${escapeHtml(defaultPreset.answer)}</textarea>
            </div>
          </div>

          <div class="checker-controls">
            <div class="control-left">
              <label class="slider-wrap" for="threshold-slider">
                Min support threshold:
                <input id="threshold-slider" type="range" min="0.50" max="0.95" step="0.01" value="0.72">
                <output id="threshold-output">0.72</output>
              </label>
              <button type="button" class="byok-toggle" id="byok-toggle">Use your own Decision Models API key (BYOK)</button>
            </div>
            <button type="button" class="btn btn-accent btn-lg" id="run-check-btn">Verify Citations in EU-TEE →</button>
          </div>

          <div class="byok-row" id="byok-row">
            <label for="byok-key-input" style="font-size:12.5px;font-weight:600;">Decision Models API Key:</label>
            <input id="byok-key-input" type="text" class="byok-input" placeholder="s1_live_... (never stored; forwarded only to api.decisionmodels.io)" autocomplete="off" spellcheck="false">
            <a href="https://decisionmodels.io" target="_blank" rel="noopener" style="font-size:12px;">Get API key →</a>
          </div>

          <div class="result-panel is-hidden" id="result-panel" aria-live="polite">
            <div id="checker-error" class="error-box" style="display:none;"></div>
            <div class="decision-banner" id="decision-banner">
              <div>
                <span class="decision-badge" id="decision-badge">—</span>
                <p class="decision-reason" id="decision-reason"></p>
              </div>
              <div class="meta-chips" id="result-meta"></div>
            </div>

            <div class="inline-diff">
              <span class="inline-diff-label">Inline Evidence Highlight (Green = Supported · Amber = Unsupported · Red = Contradicted)</span>
              <div id="inline-diff-body"></div>
            </div>

            <div class="claims-list" id="claims-list"></div>

            <div class="snippet-box">
              <div class="snippet-tabs">
                <div class="tab-group">
                  <button type="button" class="tab-btn is-active" data-tab="python">Python SDK</button>
                  <button type="button" class="tab-btn" data-tab="langchain">LangChain LCEL</button>
                  <button type="button" class="tab-btn" data-tab="ts">TypeScript</button>
                  <button type="button" class="tab-btn" data-tab="curl">cURL</button>
                </div>
                <button type="button" class="copy-btn" id="copy-snippet-btn">Copy snippet</button>
              </div>
              <pre class="snippet-code"><code id="snippet-code"></code></pre>
            </div>

            <div class="post-result-cta">
              <p><strong>Ready to gate your production RAG bot?</strong> Get 50,000 hosted EU-TEE checks/month, threshold tuning, eval sets &amp; escalation webhook for <strong>€49/mo net</strong> — or call <code>reax-1.5</code> directly at $0.041/1M tokens.</p>
              <a href="#pricing" class="btn btn-primary btn-sm">Upgrade to Pro (€49/mo) →</a>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section class="section" id="benchmark">
      <div class="container">
        <div class="section-head">
          <h2>Verified 50-Case Quality Benchmark (EN + DE)</h2>
          <p>Hard, reproducible numbers — not marketing promises. Every run uses real live calls to EU-TEE <code>reax-1.5</code> across 25 faithfully grounded answers and 25 subtle hallucinations (wrong prices, altered refund windows, invented SLAs, reversed German Widerruf rules).</p>
        </div>
        ${evalSummaryHtml}
      </div>
    </section>

    <section class="section section-alt" id="comparison">
      <div class="container">
        <div class="section-head">
          <h2>Transparent Cost &amp; EU Compliance Comparison</h2>
          <p>Verified against live vendor pricing pages. No hyperscaler lock-in, no self-hosted GPU ops, and attested EU Trusted Execution Environments out of the box.</p>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Solution</th>
                <th>Verified Public Pricing</th>
                <th>EU-TEE &amp; Zero Retention</th>
                <th>Cloud Lock-In</th>
                <th>Status (Dec 2026)</th>
              </tr>
            </thead>
            <tbody>
              <tr class="is-highlight">
                <td><strong>Decision Models RAG Gate</strong><br><small><code>reax-1.5</code> EU-TEE / Hosted Pro</small></td>
                <td><strong>$0.041 / 1M input tokens</strong> (output free; ~$0.00012 per 3K-token check) · Hosted Pro <strong>€49/mo net</strong> (50K checks)</td>
                <td><strong>Yes</strong> — AMD SEV-SNP + NVIDIA CC attested EU nodes, GDPR DPA, zero content logging</td>
                <td>None (HTTPS API + MIT Python/TS SDK)</td>
                <td><strong>Live &amp; GA</strong></td>
              </tr>
              <tr>
                <td><strong>Patronus Lynx</strong></td>
                <td>Hosted product retired (research paper only)</td>
                <td>No hosted service</td>
                <td>Discontinued</td>
                <td><strong>Retired</strong> (<a href="/patronus-lynx-alternative">migration guide</a>)</td>
              </tr>
              <tr>
                <td><strong>AWS Bedrock Contextual Grounding</strong></td>
                <td>$0.10 per 1,000 text units (up to 1,000 chars each)</td>
                <td>AWS Guardrails (non-TEE standard cloud)</td>
                <td>AWS Bedrock account &amp; IAM required</td>
                <td>Active (<a href="/vs-aws-bedrock-groundedness">compare</a>)</td>
              </tr>
              <tr>
                <td><strong>Azure AI Content Safety Groundedness</strong></td>
                <td>$0.38 per 1,000 text records (5,000 free/mo, up to 1,000 chars each)</td>
                <td>Azure regional cloud (non-TEE)</td>
                <td>Azure subscription &amp; resource required</td>
                <td>Active (<a href="/vs-aws-bedrock-groundedness">compare</a>)</td>
              </tr>
              <tr>
                <td><strong>Vectara HHEM (Open Weights)</strong></td>
                <td>Self-hosted GPU / infra cost</td>
                <td>Self-managed only</td>
                <td>You manage GPU serving &amp; scaling</td>
                <td>Open weights</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <section class="section" id="pricing">
      <div class="container">
        <div class="section-head">
          <h2>Simple, Predictable Pricing</h2>
          <p>Start free in the browser, integrate directly via our Jev-compatible Decision Models API, or launch the hosted Pro gate in one click.</p>
        </div>
        <div class="pricing-grid">
          <div class="price-card">
            <div>
              <span class="pill">Free Online Checker</span>
              <div class="price-tag">€0 <small>/ forever</small></div>
              <p style="font-size:13.5px;color:var(--ink-muted);">Test real EU-TEE sentence verification in 10 seconds with zero signup.</p>
              <ul class="feature-list">
                <li>20 live EU-TEE checks per day (no login)</li>
                <li>Sentence-level <code>supported</code> / <code>contradicted</code> / <code>unsupported</code> scores</li>
                <li>Deterministic quote &amp; URL citation checks</li>
                <li>Copyable Python, LangChain &amp; TypeScript snippets</li>
              </ul>
            </div>
            <a href="#checker" class="btn btn-outline">Use Free Checker ↑</a>
          </div>

          <div class="price-card is-featured">
            <div>
              <span class="pill pill-blue">Most Popular · Production Ready</span>
              <div class="price-tag">€49 <small>/ month net</small></div>
              <p style="font-size:13.5px;color:var(--ink-muted);">Hosted Pro Workspace for SaaS &amp; support-AI teams shipping RAG bots in production.</p>
              <ul class="feature-list">
                <li><strong>50,000 hosted EU-TEE checks / month</strong> (<code>reax-1.5</code>)</li>
                <li>Dedicated <code>POST /api/pro/check</code> gate key issued immediately after checkout</li>
                <li>Per-domain threshold tuning (<code>send</code> / <code>regenerate</code> / <code>escalate</code>)</li>
                <li>Reproducible 50+ case regression eval suite &amp; JSONL audit metadata</li>
                <li>GDPR Art. 28 DPA / AVV included · zero content retention · cancel anytime</li>
              </ul>
              <label class="consent-box" for="pro-consent">
                <input type="checkbox" id="pro-consent">
                <span>B2B order: I accept the <a href="/terms" target="_blank">Terms &amp; Additional Gate Terms</a> and <a href="https://decisionmodels.io/legal/dpa" target="_blank" rel="noopener">GDPR DPA/AVV</a>. VAT is calculated in Stripe Checkout.</span>
              </label>
              <div id="pro-consent-error" style="display:none;color:var(--red);font-size:12px;margin-bottom:8px;">Please confirm the B2B Terms &amp; DPA checkbox before continuing to Stripe Checkout.</div>
            </div>
            <button type="button" class="btn btn-accent btn-lg" data-checkout-btn data-consent-checkbox="pro-consent">Start Pro Workspace — €49/mo →</button>
          </div>

          <div class="price-card">
            <div>
              <span class="pill">BYOK · Direct API</span>
              <div class="price-tag">$0.041 <small>/ 1M input tokens</small></div>
              <p style="font-size:13.5px;color:var(--ink-muted);">Run our MIT-licensed <code>dm-rag-gate</code> SDK directly against your own Decision Models API key.</p>
              <ul class="feature-list">
                <li>Output tokens free (EUR 0.036 / USD 0.041 per 1M input)</li>
                <li>EU-TEE <code>reax-1.5</code> (up to 3 claims per call, 28K context)</li>
                <li>200 free one-time starter requests on <code>decisionmodels.io</code></li>
                <li>MIT Python &amp; TypeScript packages on GitHub</li>
              </ul>
            </div>
            <a href="https://decisionmodels.io" target="_blank" rel="noopener" class="btn btn-outline">Get Direct API Key →</a>
          </div>
        </div>
      </div>
    </section>

    <section class="section section-alt">
      <div class="container">
        <div class="section-head">
          <h2>Migration Guides &amp; Framework Recipes</h2>
          <p>Drop-in guides built for engineers replacing retired tools or cutting cloud guardrail costs.</p>
        </div>
        <div class="cards-grid">
          <div class="info-card">
            <h3><a href="/patronus-lynx-alternative">Patronus Lynx Alternative (2026) →</a></h3>
            <p>Patronus retired its evaluation platform and Lynx product. Migrate your hallucination gate to EU-TEE <code>reax-1.5</code> in under 15 lines of code.</p>
          </div>
          <div class="info-card">
            <h3><a href="/rag-hallucination-check-api">EU RAG Hallucination Check API →</a></h3>
            <p>Full REST contract, deterministic quote/URL verification, calibrated probability bars, and zero-retention EU-TEE architecture.</p>
          </div>
          <div class="info-card">
            <h3><a href="/vs-aws-bedrock-groundedness">vs AWS Bedrock &amp; Azure Groundedness →</a></h3>
            <p>Unit-cost math comparing AWS Bedrock ($0.10/1K) and Azure ($0.38/1K) against Decision Models EU-TEE ($0.041/1M tokens) without cloud lock-in.</p>
          </div>
          <div class="info-card">
            <h3><a href="/langchain-citation-gate">LangChain &amp; LlamaIndex Citation Gate →</a></h3>
            <p>Copyable LCEL <code>RunnableLambda</code> and LlamaIndex postprocessor middleware that blocks unsupported answers before users see them.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="section" id="faq">
      <div class="container">
        <div class="section-head">
          <h2>Frequently Asked Questions</h2>
        </div>
        <div class="faq-list">
          <details class="faq-item" open>
            <summary>How is this different from prompting GPT-4o or Claude as a judge?</summary>
            <p>Autoregressive LLM judges generate verbose text, add seconds of latency, and produce poorly calibrated confidence scores. <code>reax-1.5</code> is a dedicated Jev-compatible typed-decision model that evaluates up to 3 claims per call inside an attested EU TEE and returns calibrated probability distributions across <code>supported</code>, <code>contradicted</code>, and <code>unsupported</code> in a single forward pass at $0.041 per million input tokens (output free).</p>
          </details>
          <details class="faq-item">
            <summary>Does RAG Evidence Gate guarantee that a response is factually true in the real world?</summary>
            <p>No. A citation gate verifies whether every claim in a drafted answer is entailed by, contradicted by, or unsupported by the source passages you pass in. If your underlying knowledge base article is outdated, a grounded claim can still be factually outdated. Use it as a fast pre-send decision-support gate with human escalation on critical or contradicted claims.</p>
          </details>
          <details class="faq-item">
            <summary>What happens to our passages and support answers under GDPR?</summary>
            <p>All requests execute exclusively on attested EU Trusted Execution Environment nodes (AMD SEV-SNP + NVIDIA Confidential Computing) with zero fallback to non-TEE or non-EU hardware. Request and response bodies are never written to application logs or used for training. Businesses receive a GDPR Art. 28 Data Processing Agreement (AVV/DPA).</p>
          </details>
          <details class="faq-item">
            <summary>Can I test my own API key or self-host the SDK?</summary>
            <p>Yes. Click "Use your own Decision Models API key (BYOK)" in the checker above (your key is sent only for that request and never stored), or install our MIT-licensed <code>dm-rag-gate</code> Python/TypeScript SDK directly from GitHub.</p>
          </details>
        </div>
      </div>
    </section>
  `;

  const extraScripts = `
    <script>window.__RAG_PRESETS__ = ${JSON.stringify(PRESETS).replace(/</g, "\\u003c")};</script>
    <script src="/assets/client.js?v=1" defer></script>
  `;

  return renderLayout({
    title: "RAG Evidence & Citation Gate — EU-TEE Hallucination Check API | Decision Models",
    description:
      "Stop RAG hallucinations before customers see them. Sentence-level supported/contradicted/unsupported probabilities in attested EU-TEE (reax-1.5). Free online checker (20/day, no login), Patronus Lynx replacement, LangChain/LlamaIndex SDK & €49/mo Pro.",
    canonicalPath: "/",
    jsonLd,
    activeNav: "home",
    bodyHtml,
    extraScripts,
  });
}
