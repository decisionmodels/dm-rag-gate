import { escapeHtml, renderLayout, SITE_ORIGIN } from "./layout.mjs";

function ctaBanner(heading, sub) {
  return `
    <div class="post-result-cta" style="margin:26px 0;">
      <div>
        <strong style="font-size:15px;">${escapeHtml(heading)}</strong>
        <p style="margin:4px 0 0;font-size:13.5px;color:var(--ink-muted);">${escapeHtml(sub)}</p>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <a href="/#checker" class="btn btn-accent btn-sm">Try Free Live Checker →</a>
        <a href="/#pricing" class="btn btn-primary btn-sm">Start Pro (€49/mo)</a>
      </div>
    </div>`;
}

function breadcrumbLd(path, name) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "RAG Evidence Gate", item: `${SITE_ORIGIN}/` },
      { "@type": "ListItem", position: 2, name, item: `${SITE_ORIGIN}${path}` },
    ],
  };
}

export function renderPatronusLynxPage(evalData) {
  const perfLine = evalData
    ? `On our open 50-case bilingual RAG evaluation, <code>reax-1.5</code> EU-TEE caught <strong>${evalData.ungrounded_caught}/${evalData.ungrounded_total}</strong> ungrounded/contradicted claims and passed <strong>${evalData.supported_passed}/${evalData.supported_total}</strong> faithful answers at <strong>${evalData.latency_ms.p50} ms</strong> median latency (~$${Number(evalData.tokens.est_usd_per_1k_checks).toFixed(3)} per 1,000 checks).`
    : `<code>reax-1.5</code> runs on attested EU-TEE hardware at $0.041 per million input tokens (output free), evaluating up to 3 claims per request.`;

  const faqs = [
    {
      q: "Was Patronus Lynx discontinued?",
      a: "Yes. According to Patronus AI's official documentation (docs.patronus.ai), the legacy Patronus evaluation platform and hosted Lynx product have been permanently retired, while the research paper remains available.",
    },
    {
      q: "How do I replace Patronus Lynx in Python?",
      a: "Install dm-rag-gate from GitHub (pip install git+https://github.com/decisionmodels/dm-rag-gate.git) with a Decision Models API key, or send JSON directly to the Hosted Pro REST endpoint POST https://evidence.decisionmodels.io/api/pro/check.",
    },
  ];

  const jsonLd = [
    breadcrumbLd("/patronus-lynx-alternative", "Patronus Lynx Alternative"),
    {
      "@context": "https://schema.org",
      "@type": "TechArticle",
      headline: "Patronus Lynx Alternative (2026): Migrate RAG Hallucination Checks to EU-TEE",
      url: `${SITE_ORIGIN}/patronus-lynx-alternative`,
      author: { "@type": "Organization", name: "Decision Models" },
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: faqs.map((f) => ({
        "@type": "Question",
        name: f.q,
        acceptedAnswer: { "@type": "Answer", text: f.a },
      })),
    },
  ];

  const bodyHtml = `
    <section class="section">
      <div class="container prose">
        <div class="eyebrow-row">
          <span class="pill pill-amber">Migration Guide · 2026</span>
          <span class="pill pill-green">EU-TEE · reax-1.5</span>
        </div>
        <h1>Patronus Lynx Alternative: Migrate RAG Hallucination Checks to Attested EU-TEE</h1>
        <p>
          Patronus AI has <a href="https://docs.patronus.ai/docs/research_and_differentiators/Lynx/base" target="_blank" rel="noopener">permanently retired its evaluation platform and hosted Lynx product</a> (leaving the historical research paper).
          If your customer-support bot or documentation RAG pipeline relied on Lynx for hallucination detection, you can migrate to <strong>Decision Models RAG Evidence &amp; Citation Gate</strong> in under 15 lines of code — with attested EU Trusted Execution Environments (AMD SEV-SNP + NVIDIA CC), zero retention, and sentence-level probabilities.
        </p>

        ${ctaBanner("Test your existing Lynx prompts live in 10 seconds", "20 free EU-TEE checks per day with zero signup — or drop in your own Decision Models API key.")}

        <h2>What changes when moving from Patronus Lynx to Decision Models</h2>
        <div class="table-wrap" style="margin:16px 0;">
          <table class="data-table">
            <thead>
              <tr><th>Capability</th><th>Patronus Lynx (Retired)</th><th>Decision Models RAG Gate (<code>reax-1.5</code>)</th></tr>
            </thead>
            <tbody>
              <tr><td><strong>Availability</strong></td><td>Hosted platform permanently discontinued</td><td><strong>Live &amp; GA</strong> on attested EU-TEE nodes</td></tr>
              <tr><td><strong>Output Signal</strong></td><td>Pass/fail faithfulness verdict</td><td>Typed-decision <code>supported</code> / <code>contradicted</code> / <code>unsupported</code> probabilities per sentence + <code>send</code> / <code>regenerate</code> / <code>escalate</code> gate</td></tr>
              <tr><td><strong>Deterministic Citations</strong></td><td>Separate implementation required</td><td>Built-in URL, bracket <code>[1]</code>, and verbatim quote check before model scoring</td></tr>
              <tr><td><strong>EU Data Protection</strong></td><td>US-hosted legacy SaaS</td><td>EU-only attested TEE, zero content logging, GDPR Art. 28 DPA/AVV</td></tr>
              <tr><td><strong>Pricing</strong></td><td>No longer sold</td><td><strong>$0.041 / 1M input tokens</strong> direct API (output free) or <strong>€49/mo net</strong> Hosted Pro (50,000 checks/billing month)</td></tr>
            </tbody>
          </table>
        </div>

        <h2>15-Line Migration Snippet (Python Direct API)</h2>
        <p>Replace your legacy Lynx client call with <code>dm-rag-gate</code> (MIT-licensed, zero external dependencies, using a Decision Models API key from <code>decisionmodels.io</code>):</p>
        <pre><code># pip install git+https://github.com/decisionmodels/dm-rag-gate.git
# export DECISIONMODELS_API_KEY="s1_live_..."
from dm_rag_gate import check_answer

# Previously: patronus.evaluate("lynx", evaluated_model_output=answer, retrieved_context=passages)
result = check_answer(
    answer=drafted_answer,
    passages=retrieved_passages,
    support_threshold=0.72,          # tune per support queue
    contradiction_threshold=0.35,    # immediate escalate on policy conflict
)

print(result.decision)               # "send" | "regenerate" | "escalate"
for c in result.claims:
    print(c.label, c.probabilities)  # {"supported": 0.96, "contradicted": 0.01, "unsupported": 0.03}</code></pre>

        <h2>Measured EU-TEE Benchmark</h2>
        <p>${perfLine} <a href="https://github.com/decisionmodels/dm-rag-gate/tree/main/eval" target="_blank" rel="noopener">Inspect the full dataset and runner on GitHub →</a></p>

        <h2>Migration FAQ</h2>
        <div class="faq-list" style="margin:12px 0 20px;">
          ${faqs
            .map(
              (f, idx) => `
          <details class="faq-item"${idx === 0 ? " open" : ""}>
            <summary>${escapeHtml(f.q)}</summary>
            <p>${escapeHtml(f.a)}</p>
          </details>`
            )
            .join("")}
        </div>

        <h2>Next Steps</h2>
        <ul>
          <li><a href="/#checker">Run synthetic Lynx test cases in the free browser checker</a> (20 checks/day, no login).</li>
          <li><a href="/langchain-citation-gate">Copy our LangChain &amp; LlamaIndex middleware recipe</a>.</li>
          <li><a href="/pro">Launch the Hosted Pro Workspace (€49/mo net)</a> for 50,000 monthly checks, threshold tuning, and GDPR DPA.</li>
        </ul>
      </div>
    </section>
  `;

  return renderLayout({
    title: "Patronus Lynx Alternative (2026) — EU-TEE RAG Gate",
    description:
      "Patronus Lynx is retired. Migrate RAG hallucination checks to Decision Models reax-1.5 EU-TEE with sentence-level probabilities in 15 lines of code.",
    canonicalPath: "/patronus-lynx-alternative",
    jsonLd,
    activeNav: "lynx",
    bodyHtml,
  });
}

export function renderHallucinationApiPage(evalData) {
  const jsonLd = [
    breadcrumbLd("/rag-hallucination-check-api", "RAG Hallucination Check API"),
    {
      "@context": "https://schema.org",
      "@type": "TechArticle",
      headline: "RAG Hallucination Check API in the EU (Attested TEE, Zero Retention)",
      url: `${SITE_ORIGIN}/rag-hallucination-check-api`,
      author: { "@type": "Organization", name: "Decision Models" },
    },
  ];

  const latText = evalData
    ? `Measured median latency on our 50-case evaluation is <strong>${evalData.latency_ms.p50} ms</strong> (p95 ${evalData.latency_ms.p95} ms), catching <strong>${evalData.ungrounded_caught}/${evalData.ungrounded_total}</strong> hallucinations.`
    : `Up to 3 claims are evaluated together in one forward pass on attested EU-TEE hardware.`;

  const bodyHtml = `
    <section class="section">
      <div class="container prose">
        <div class="eyebrow-row">
          <span class="pill pill-green">EU-TEE API Reference</span>
          <span class="pill pill-blue">POST /v1/systemone · reax-1.5</span>
        </div>
        <h1>RAG Hallucination Check API for EU Production Systems</h1>
        <p>
          Checking whether a customer-support bot's drafted answer actually matches its retrieved source passages requires two layers:
          <strong>deterministic code checks</strong> (URL existence, bracket citation bounds, verbatim quotes) paired with a <strong>typed-decision model</strong> that scores semantic entailment vs. contradiction in a single forward pass.
        </p>

        ${ctaBanner("Try the API live without writing code", "Paste synthetic retrieved chunks and a drafted response in our free EU-TEE checker.")}

        <h2>Direct EU-TEE API Request (<code>reax-1.5</code>)</h2>
        <p><code>reax-1.5</code> accepts up to <strong>3 named claims per call</strong> (up to 28,672 input tokens) on attested EU-TEE nodes (AMD SEV-SNP + NVIDIA Confidential Computing), returning typed probability distributions with output tokens free.</p>
        <pre><code>curl -sS https://api.decisionmodels.io/v1/systemone \\
  -H "Authorization: Bearer $DECISIONMODELS_API_KEY" \\
  -H "Content-Type: application/json" \\
  -H "S1-Region: eu" \\
  -d '{
    "model": "reax-1.5",
    "state": {
      "source_passages": "[1] Pro costs EUR 49/mo net for 50,000 checks. Unused checks do not roll over.",
      "claims_to_verify": {
        "c1": "Pro costs EUR 49/mo net for 50,000 checks.",
        "c2": "Unused checks roll over for 90 days."
      }
    },
    "questions": {
      "c1": {
        "type": "choice",
        "instructions": "Verify claim c1 strictly against source_passages.",
        "criteria": {
          "supported": "Explicitly stated or directly entailed by source_passages.",
          "contradicted": "Conflicts with or alters a fact/number/rule in source_passages.",
          "unsupported": "Introduces claims absent from source_passages."
        }
      },
      "c2": {
        "type": "choice",
        "instructions": "Verify claim c2 strictly against source_passages.",
        "criteria": {
          "supported": "Explicitly stated or directly entailed by source_passages.",
          "contradicted": "Conflicts with or alters a fact/number/rule in source_passages.",
          "unsupported": "Introduces claims absent from source_passages."
        }
      }
    }
  }'</code></pre>

        <h2>Hosted Gate Endpoint (<code>POST /api/pro/check</code>)</h2>
        <p>Prefer not to build sentence segmentation, batching, retry handling, and deterministic citation checking yourself? The Hosted Pro Workspace (€49/month net for 50,000 checks per billing month) exposes a single-call JSON endpoint authenticated with your <code>rg_pro_...</code> bearer token:</p>
        <pre><code>POST https://evidence.decisionmodels.io/api/pro/check
Authorization: Bearer rg_pro_YOUR_TOKEN
Content-Type: application/json

{
  "passages": ["Pro costs EUR 49/mo net for 50,000 checks. Unused checks do not roll over."],
  "answer": "Pro costs EUR 49/mo net. Unused checks roll over for 90 days.",
  "support_threshold": 0.72,
  "contradiction_threshold": 0.35
}</code></pre>

        <h2>Why EU-TEE Matters for Support &amp; Internal Docs</h2>
        <ul>
          <li><strong>No non-TEE fallback:</strong> If attested EU-TEE capacity is saturated, <code>reax-1.5</code> returns an unbilled HTTP <code>503 capacity_limit</code> instead of silently spilling to ordinary cloud GPUs.</li>
          <li><strong>Zero content retention:</strong> Passages and drafted answers are never written to application logs or used for model training.</li>
          <li><strong>GDPR Art. 28 DPA/AVV:</strong> Available from day one for European SaaS and enterprise teams (<a href="https://decisionmodels.io/legal/dpa" target="_blank" rel="noopener">read DPA</a>).</li>
          <li><strong>Latency &amp; accuracy:</strong> ${latText}</li>
        </ul>

        <p><a href="/vs-aws-bedrock-groundedness">Compare EU-TEE pricing against AWS Bedrock &amp; Azure →</a></p>
      </div>
    </section>
  `;

  return renderLayout({
    title: "RAG Hallucination Check API (EU-TEE) | Decision Models",
    description:
      "EU-TEE RAG hallucination and citation verification API powered by reax-1.5. Sentence-level probabilities at $0.041/1M input tokens.",
    canonicalPath: "/rag-hallucination-check-api",
    jsonLd,
    activeNav: "api",
    bodyHtml,
  });
}

export function renderVsBedrockPage(evalData) {
  const estPer1k = evalData ? `$${Number(evalData.tokens.est_usd_per_1k_checks).toFixed(3)}` : "~$0.015";
  const jsonLd = [
    breadcrumbLd("/vs-aws-bedrock-groundedness", "vs AWS Bedrock & Azure"),
    {
      "@context": "https://schema.org",
      "@type": "TechArticle",
      headline: "Decision Models EU-TEE vs AWS Bedrock Contextual Grounding & Azure Groundedness",
      url: `${SITE_ORIGIN}/vs-aws-bedrock-groundedness`,
      author: { "@type": "Organization", name: "Decision Models" },
    },
  ];

  const bodyHtml = `
    <section class="section">
      <div class="container prose">
        <div class="eyebrow-row">
          <span class="pill pill-blue">Pricing &amp; Architecture Comparison</span>
          <span class="pill pill-green">Checked 28 Dec 2026</span>
        </div>
        <h1>EU-TEE RAG Citation Gate vs. AWS Bedrock Grounding &amp; Azure Content Safety</h1>
        <p>
          Hyperscaler grounding filters bill per 1,000-character unit (covering source, query, and response characters) and tie your verification pipeline to AWS IAM or Azure subscriptions.
          Decision Models runs <code>reax-1.5</code> inside attested EU Trusted Execution Environments (AMD SEV-SNP + NVIDIA CC) with transparent token pricing and zero cloud lock-in.
        </p>

        <div class="table-wrap" style="margin:20px 0;">
          <table class="data-table">
            <thead>
              <tr>
                <th>Metric</th>
                <th>Decision Models (<code>reax-1.5</code> EU-TEE)</th>
                <th>AWS Bedrock Contextual Grounding</th>
                <th>Azure AI Content Safety Groundedness</th>
              </tr>
            </thead>
            <tbody>
              <tr class="is-highlight">
                <td><strong>Published List Price (28 Dec 2026)</strong></td>
                <td><strong>$0.041 / 1M input tokens</strong> (output free)<br>Hosted Pro: <strong>€49/mo net</strong> (50,000 checks/billing month)</td>
                <td><strong>$0.10 / 1,000 text units</strong><br><small>(1 unit = up to 1,000 chars incl. source, query &amp; response)</small></td>
                <td><strong>$0.375 / 1,000 Standard text records</strong><br><small>(Azure Retail Prices API, West Europe; 1 record = up to 1,000 chars; F0 free tier marks Groundedness N/A)</small></td>
              </tr>
              <tr>
                <td><strong>Illustrative 50,000 checks/mo (~2,500 chars / ~650 tokens each)</strong></td>
                <td><strong>~$1.33 direct API</strong> (or €49/mo Hosted Pro gate with sentence splitting &amp; eval suite)</td>
                <td>~$15.00 (3 text units × 50K) + AWS Guardrails setup</td>
                <td>~$56.25 (3 Standard text records × 50K = 150K records at $0.375/1K)</td>
              </tr>
              <tr>
                <td><strong>EU Trusted Execution Environment (TEE)</strong></td>
                <td><strong>Yes — attested AMD SEV-SNP + NVIDIA CC</strong>, no non-TEE fallback</td>
                <td>Standard cloud compute (no TEE attestation on Guardrails)</td>
                <td>Standard Azure regional cloud (no TEE attestation)</td>
              </tr>
              <tr>
                <td><strong>Sentence-Level Probabilities</strong></td>
                <td><strong>Yes</strong> — <code>supported</code> / <code>contradicted</code> / <code>unsupported</code> per sentence</td>
                <td>Grounding &amp; relevance score</td>
                <td>Detected / ungrounded span flags</td>
              </tr>
              <tr>
                <td><strong>Open-Source SDK &amp; Reproducible Eval</strong></td>
                <td><strong>MIT</strong> Python &amp; TypeScript SDK + 50-case eval</td>
                <td>AWS SDK only</td>
                <td>Azure SDK only</td>
              </tr>
              <tr>
                <td><strong>Primary Sources</strong></td>
                <td><a href="https://decisionmodels.io/pricing" target="_blank" rel="noopener">decisionmodels.io/pricing</a></td>
                <td><a href="https://aws.amazon.com/bedrock/pricing/" target="_blank" rel="noopener">aws.amazon.com/bedrock/pricing</a></td>
                <td><a href="https://learn.microsoft.com/en-us/azure/ai-services/content-safety/overview" target="_blank" rel="noopener">Microsoft Content Safety limits</a> · <a href="https://prices.azure.com/api/retail/prices" target="_blank" rel="noopener">Azure Retail Prices API (westeurope)</a></td>
              </tr>
            </tbody>
          </table>
        </div>

        <p style="font-size:13.5px;color:var(--ink-muted);">
          Note on unit math: AWS and Azure bill per 1,000-character chunk (so a 2,500-character RAG context + answer consumes 3 billable units per check). On our live 50-case support benchmark, average input size was ~${evalData ? Math.round(evalData.tokens.avg_input_tokens_per_check) : 354} tokens, costing <strong>${estPer1k} per 1,000 checks</strong> on direct <code>reax-1.5</code> API.
        </p>

        <h2>When AWS or Azure still makes sense</h2>
        <p>If your enterprise procurement requires all AI spend to draw down an existing AWS EDP or Azure MACC commit and you do not require hardware-attested EU-TEE isolation, staying inside Bedrock or Azure Content Safety can be simpler operationally. If you want cloud-agnostic EU-TEE isolation, transparent per-sentence probabilities, and instant drop-in LangChain/LlamaIndex integration, Decision Models is built for you.</p>

        ${ctaBanner("Compare live on your own RAG passages", "Run 20 free EU-TEE checks/day right now with zero signup.")}
      </div>
    </section>
  `;

  return renderLayout({
    title: "EU-TEE RAG Gate vs AWS Bedrock & Azure Groundedness",
    description:
      "Pricing comparison checked 28 Dec 2026: Decision Models reax-1.5 EU-TEE ($0.041/1M tokens) vs AWS Bedrock ($0.10/1K text units) and Azure ($0.375/1K text records).",
    canonicalPath: "/vs-aws-bedrock-groundedness",
    jsonLd,
    activeNav: "vs",
    bodyHtml,
  });
}

export function renderLangchainPage() {
  const jsonLd = [
    breadcrumbLd("/langchain-citation-gate", "LangChain & LlamaIndex Citation Gate"),
    {
      "@context": "https://schema.org",
      "@type": "TechArticle",
      headline: "LangChain & LlamaIndex Citation Gate in 15 Lines of Code",
      url: `${SITE_ORIGIN}/langchain-citation-gate`,
      author: { "@type": "Organization", name: "Decision Models" },
    },
  ];

  const bodyHtml = `
    <section class="section">
      <div class="container prose">
        <div class="eyebrow-row">
          <span class="pill pill-green">Copyable Recipe · MIT</span>
          <span class="pill pill-blue">LangChain LCEL &amp; LlamaIndex</span>
        </div>
        <h1>LangChain &amp; LlamaIndex Citation Gate in 15 Lines of Code</h1>
        <p>
          Stop shipping unverified RAG answers to end users. Drop <code>dm-rag-gate</code> right after your retriever + generator chain so every sentence is verified against the exact retrieved documents inside an attested EU TEE (<code>reax-1.5</code>) before sending.
        </p>

        <h2>1. Direct API Path (Python SDK + <code>decisionmodels.io</code> API Key)</h2>
        <p>The Python &amp; TypeScript SDKs call <code>POST https://api.decisionmodels.io/v1/systemone</code> directly using your <strong>Decision Models API key</strong> (<code>s1_live_...</code>). For the Hosted Pro REST endpoint (<code>rg_pro_...</code> keys), see section 5 below.</p>
        <pre><code># Python (zero external dependencies)
pip install git+https://github.com/decisionmodels/dm-rag-gate.git

# Export your Decision Models API key from https://decisionmodels.io
export DECISIONMODELS_API_KEY="s1_live_..."</code></pre>

        <h2>2. LangChain LCEL Drop-In (<code>RunnableLambda</code>)</h2>
        <pre><code>from langchain_core.runnables import RunnableLambda
from dm_rag_gate import langchain_citation_gate

# rag_chain returns {"answer": str, "context": list[Document]}
citation_gate = RunnableLambda(
    langchain_citation_gate(
        support_threshold=0.72,
        contradiction_threshold=0.35,
    )
)

verified_chain = rag_chain | citation_gate
res = verified_chain.invoke({"question": "Do unused monthly checks roll over?"})

if res["decision"] == "send":
    reply = res["answer"]
elif res["decision"] == "regenerate":
    reply = strict_regenerate(res["context"], res["gate"]["claims"])
else:  # "escalate" — policy contradiction or major unsupported claim
    reply = "I'm routing this to a human specialist to confirm the exact policy."</code></pre>

        <h2>3. LlamaIndex Response Verification</h2>
        <pre><code>from dm_rag_gate import llamaindex_verify_response

response = query_engine.query("What is the withdrawal window under German law?")
gate = llamaindex_verify_response(response, support_threshold=0.75)

if gate.decision != "send":
    print("Blocked:", gate.decision, gate.reason)
    for claim in gate.claims:
        if claim.action != "send":
            print("  Flagged:", claim.sentence, claim.probabilities)</code></pre>

        <h2>4. TypeScript / Node.js (LangChain.js &amp; Vercel AI SDK)</h2>
        <pre><code># Install directly from GitHub (zero dependencies, Node 18+)
npm install github:decisionmodels/dm-rag-gate</code></pre>
        <pre><code>import { checkRagEvidence } from "@decisionmodels/rag-gate";

const gate = await checkRagEvidence({
  answer: draftedAnswer,
  passages: retrievedDocs.map((d) =&gt; d.pageContent),
  supportThreshold: 0.72, // uses process.env.DECISIONMODELS_API_KEY
});

if (gate.decision !== "send") {
  // Regenerate strictly from retrievedDocs or escalate to human support
  console.warn(gate.decision, gate.reason);
}</code></pre>

        <h2>5. Hosted Pro Workspace REST Path (<code>rg_pro_...</code> Bearer Token)</h2>
        <p>Using the <a href="/pro">Hosted Pro Workspace (€49/month net)</a>? Call <code>POST https://evidence.decisionmodels.io/api/pro/check</code> with your <code>rg_pro_...</code> bearer token — no SDK setup required:</p>
        <pre><code>import urllib.request, json, os

req = urllib.request.Request(
    "https://evidence.decisionmodels.io/api/pro/check",
    data=json.dumps({
        "passages": retrieved_passages,
        "answer": drafted_answer,
        "support_threshold": 0.72,
    }).encode(),
    headers={
        "Authorization": f"Bearer {os.environ['RAG_GATE_PRO_TOKEN']}",
        "Content-Type": "application/json",
    },
)
gate = json.loads(urllib.request.urlopen(req, timeout=35).read().decode())
# gate["decision"] -> "send" | "regenerate" | "escalate"</code></pre>

        ${ctaBanner("Test your LangChain prompt & chunks interactively", "Verify sentence-level probabilities and tune your support threshold before deploying.")}
      </div>
    </section>
  `;

  return renderLayout({
    title: "LangChain & LlamaIndex Citation Gate in 15 Lines",
    description:
      "Copyable 15-line Python and TypeScript RAG citation gate for LangChain LCEL and LlamaIndex. Blocks hallucinations via EU-TEE reax-1.5.",
    canonicalPath: "/langchain-citation-gate",
    jsonLd,
    activeNav: "langchain",
    bodyHtml,
  });
}
