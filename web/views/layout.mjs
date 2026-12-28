export const SITE_ORIGIN = process.env.SITE_ORIGIN || "https://evidence.decisionmodels.io";

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function renderLayout({
  title,
  description,
  canonicalPath = "/",
  ogTitle = null,
  ogDescription = null,
  jsonLd = [],
  activeNav = "",
  bodyHtml = "",
  extraScripts = "",
}) {
  const canonicalUrl = `${SITE_ORIGIN}${canonicalPath.startsWith("/") ? canonicalPath : `/${canonicalPath}`}`;
  const jsonLdTags = jsonLd
    .map((obj) => `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, "\\u003c")}</script>`)
    .join("\n  ");

  const navLink = (href, label, key) =>
    `<a href="${href}" class="nav-link${activeNav === key ? " is-active" : ""}">${label}</a>`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}">
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}">
  <meta name="robots" content="index, follow">
  <meta name="theme-color" content="#0f172a">

  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Decision Models — RAG Evidence & Citation Gate">
  <meta property="og:title" content="${escapeHtml(ogTitle || title)}">
  <meta property="og:description" content="${escapeHtml(ogDescription || description)}">
  <meta property="og:url" content="${escapeHtml(canonicalUrl)}">
  <meta property="og:image" content="${SITE_ORIGIN}/assets/og-card.png?v=2">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="RAG Evidence &amp; Citation Gate — example of a contradicted answer flagged by Decision Models reax-1.5">

  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:site" content="@DecisionModels">
  <meta name="twitter:title" content="${escapeHtml(ogTitle || title)}">
  <meta name="twitter:description" content="${escapeHtml(ogDescription || description)}">
  <meta name="twitter:image" content="${SITE_ORIGIN}/assets/og-card.png?v=2">
  <meta name="twitter:image:alt" content="RAG Evidence &amp; Citation Gate — example of a contradicted answer flagged by Decision Models reax-1.5">

  <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230f172a'/%3E%3Cpath d='M9 16.5l4.5 4.5L23 11.5' stroke='%2310b981' stroke-width='3' fill='none' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E">
  <link rel="stylesheet" href="/assets/styles.css?v=2">
  ${jsonLdTags}
</head>
<body>
  <header class="site-header">
    <div class="container header-inner">
      <a href="/" class="brand" aria-label="RAG Evidence & Citation Gate Home">
        <span class="brand-mark" aria-hidden="true">✓</span>
        <span class="brand-text">
          <strong>RAG Evidence Gate</strong>
          <small>by Decision Models</small>
        </span>
      </a>
      <nav class="site-nav" aria-label="Primary navigation">
        ${navLink("/#checker", "Live Checker", "home")}
        ${navLink("/patronus-lynx-alternative", "Lynx Migration", "lynx")}
        ${navLink("/vs-aws-bedrock-groundedness", "vs AWS & Azure", "vs")}
        ${navLink("/langchain-citation-gate", "LangChain", "langchain")}
        ${navLink("/pro", "Pro (€49/mo)", "pro")}
        <a href="/#pricing" class="btn btn-sm btn-primary nav-cta">Start Pro</a>
      </nav>
    </div>
  </header>

  <main>
    ${bodyHtml}
  </main>

  <footer class="site-footer">
    <div class="container footer-grid">
      <div class="footer-col">
        <div class="brand-footer"><strong>RAG Evidence &amp; Citation Gate</strong> · Decision Models</div>
        <p class="footer-muted">Sentence-level RAG grounding &amp; citation verification inside attested EU Trusted Execution Environments (<code>reax-1.5</code>, AMD SEV-SNP &amp; NVIDIA CC). Zero-retention default.</p>
        <p class="footer-muted footer-note">Decision-support tool verifying support against supplied source passages only — not a general truth certification. Human review remains required for binding legal or consumer rejections.</p>
      </div>
      <div class="footer-col">
        <div class="footer-heading">Guides &amp; Comparisons</div>
        <ul>
          <li><a href="/patronus-lynx-alternative">Patronus Lynx Alternative</a></li>
          <li><a href="/rag-hallucination-check-api">RAG Hallucination Check API (EU)</a></li>
          <li><a href="/vs-aws-bedrock-groundedness">vs AWS Bedrock &amp; Azure Groundedness</a></li>
          <li><a href="/langchain-citation-gate">LangChain &amp; LlamaIndex Gate</a></li>
          <li><a href="/pro">Hosted Pro Workspace (€49/mo)</a></li>
        </ul>
      </div>
      <div class="footer-col">
        <div class="footer-heading">Developers &amp; Platform</div>
        <ul>
          <li><a href="https://github.com/decisionmodels/dm-rag-gate" target="_blank" rel="noopener">GitHub: dm-rag-gate (MIT)</a></li>
          <li><a href="https://decisionmodels.io" target="_blank" rel="noopener">Decision Models API (Jev-compatible)</a></li>
          <li><a href="https://api.decisionmodels.io/v1/tee/status" target="_blank" rel="noopener">Live EU-TEE Attestation Status</a></li>
          <li><a href="https://decisionmodels.io/pricing" target="_blank" rel="noopener">Direct API Tariff ($0.041/1M)</a></li>
          <li><a href="/sitemap.xml">Sitemap</a></li>
        </ul>
      </div>
      <div class="footer-col">
        <div class="footer-heading">Legal &amp; Compliance</div>
        <ul>
          <li><a href="/impressum">Impressum (Imprint)</a></li>
          <li><a href="/privacy">Privacy &amp; Zero-Retention</a></li>
          <li><a href="/terms">Terms &amp; DPA / AVV</a></li>
          <li><a href="https://decisionmodels.io/legal/dpa" target="_blank" rel="noopener">Decision Models DPA (GDPR Art. 28)</a></li>
          <li><a href="mailto:info@decisionmodels.io">info@decisionmodels.io</a></li>
        </ul>
      </div>
    </div>
    <div class="container footer-bottom">
      <span>© 2026 productivity-boost.com Betriebs UG (haftungsbeschränkt) &amp; Co. KG · Passau, Germany · VAT ID DE296812612</span>
      <span>Jev is a trademark of TypeSafe AI. Decision Models is not affiliated with TypeSafe AI.</span>
    </div>
  </footer>

  ${extraScripts}
</body>
</html>`;
}
