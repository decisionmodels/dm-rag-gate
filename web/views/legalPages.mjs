import { renderLayout } from "./layout.mjs";

export function renderImpressumPage() {
  const bodyHtml = `
    <section class="section">
      <div class="container prose">
        <h1>Impressum (Legal Imprint)</h1>
        <p><em>Angaben gemäß § 5 DDG (Digitale-Dienste-Gesetz) · Stand: Dezember 2026</em></p>

        <h2>Anbieter / Service Provider</h2>
        <p>
          <strong>productivity-boost.com Betriebs UG (haftungsbeschränkt) &amp; Co. KG</strong><br>
          Reichenberger Str. 2<br>
          94036 Passau<br>
          Deutschland / Germany
        </p>
        <p>RAG Evidence &amp; Citation Gate (<code>evidence.decisionmodels.io</code>) ist ein Dienst von Decision Models, betrieben von der productivity-boost.com Betriebs UG (haftungsbeschränkt) &amp; Co. KG.</p>

        <h2>Vertretungsberechtigte / Represented by</h2>
        <p>
          Persönlich haftende Gesellschafterin (Komplementärin): <strong>productivity-boost.com UG (haftungsbeschränkt)</strong>, Sitz Passau, Amtsgericht Passau, HRB 8453, vertreten durch den Geschäftsführer <strong>Florian Standhartinger</strong>.
        </p>

        <h2>Kontakt / Contact</h2>
        <p>
          E-Mail: <a href="mailto:info@decisionmodels.io">info@decisionmodels.io</a><br>
          Telefon: +49 178 1981631
        </p>

        <h2>Registereintrag / Commercial Register</h2>
        <p>
          Kommanditgesellschaft (KG), Sitz Passau<br>
          Registergericht: Amtsgericht Passau<br>
          Registernummer: HRA 12725
        </p>

        <h2>Umsatzsteuer-ID / VAT ID</h2>
        <p>Umsatzsteuer-Identifikationsnummer gemäß § 27a UStG: <strong>DE296812612</strong></p>

        <h2>Verantwortlich für den Inhalt nach § 18 Abs. 2 MStV</h2>
        <p>Florian Standhartinger, Reichenberger Str. 2, 94036 Passau, Deutschland.</p>

        <h2>Verbraucherstreitbeilegung</h2>
        <p>Wir sind weder verpflichtet noch bereit, an Streitbeilegungsverfahren vor einer Verbraucherschlichtungsstelle teilzunehmen.</p>

        <h2>Markenhinweis / Trademarks</h2>
        <p>Jev is a trademark of TypeSafe AI. Decision Models is not affiliated with TypeSafe AI. Patronus, AWS, Azure, LangChain, and LlamaIndex are trademarks of their respective owners.</p>
      </div>
    </section>
  `;
  return renderLayout({
    title: "Impressum (Legal Imprint) — RAG Evidence Gate",
    description: "Legal imprint under § 5 DDG for productivity-boost.com Betriebs UG (haftungsbeschränkt) & Co. KG, Passau, Germany.",
    canonicalPath: "/impressum",
    bodyHtml,
  });
}

export function renderPrivacyPage() {
  const bodyHtml = `
    <section class="section">
      <div class="container prose">
        <h1>Privacy Notice &amp; Zero-Retention Standard (Datenschutzerklärung)</h1>
        <p><em>Last updated: 28 December 2026</em></p>

        <h2>1. Controller</h2>
        <p>
          productivity-boost.com Betriebs UG (haftungsbeschränkt) &amp; Co. KG, Reichenberger Str. 2, 94036 Passau, Germany (<a href="mailto:info@decisionmodels.io">info@decisionmodels.io</a>). See <a href="/impressum">Impressum</a> for full company details.
        </p>

        <h2>2. EU-TEE Processing &amp; Zero-Retention Default</h2>
        <ul>
          <li><strong>Attested EU-TEE Inference:</strong> Submitted source passages and drafted answers are sent exclusively to the Decision Models EU-TEE endpoint (<code>https://api.decisionmodels.io/v1/systemone</code>, <code>model: reax-1.5</code>, <code>S1-Region: eu</code>) running on attested EU Trusted Execution Environments (AMD SEV-SNP + NVIDIA Confidential Computing). Requests never spill to non-TEE or non-EU hardware.</li>
          <li><strong>No Content Storage or Training:</strong> Passages, answers, and BYOK API keys are processed in memory only. Request and response bodies are never written to application logs, databases, or training sets.</li>
          <li><strong>No Third-Party Tracking Cookies:</strong> This website sets no advertising or cross-site tracking cookies. We record minimal, consent-free aggregate page and demo counts with no personal identifiers.</li>
        </ul>

        <h2>3. Public Demo Data Restriction</h2>
        <p>
          The login-free public checker is provided for synthetic, public, or redacted test passages only. Do not submit unredacted personal customer data through the uncontracted public demo before concluding our B2B DPA.
        </p>

        <h2>4. Rate Limiting &amp; Server Security Logs</h2>
        <p>
          To enforce the free tier (20 checks/day without login), we compute an in-memory daily salted HMAC-SHA256 hash of the requesting IP address. Daily hashes are evicted automatically at UTC midnight. Infrastructure security logs containing IP addresses are retained for at most 14 days (GDPR Art. 6(1)(f)).
        </p>

        <h2>5. Stripe Checkout &amp; Pro Workspace Billing</h2>
        <p>
          When you subscribe to the Hosted Pro Workspace (€49/month net), payment processing and VAT invoicing are handled by <strong>Stripe Payments Europe, Ltd.</strong> For workspace access we store your Stripe Checkout session, customer and subscription IDs, subscription status and billing period timestamps, workspace ID, versioned legal/DPA acceptance record (<code>RAG-GATE-1.0</code> / <code>DM-DPA-1.4</code> + UTC timestamp), per-period check count, and a SHA-256 hash of your API bearer token. Statutory tax and invoice records are retained per German commercial/tax law (HGB/AO).
        </p>

        <h2>6. Data Processing Agreement (AVV / GDPR Art. 28)</h2>
        <p>
          B2B Pro subscribers conclude the <a href="https://decisionmodels.io/legal/dpa" target="_blank" rel="noopener">Decision Models Data Processing Agreement (DM-DPA-1.4)</a> via explicit click-acceptance prior to Stripe Checkout (recorded with customer ID, version, and UTC timestamp). Countersigned copies are available on request via <a href="mailto:info@decisionmodels.io">info@decisionmodels.io</a>.
        </p>

        <h2>7. Your GDPR Rights</h2>
        <p>
          You have the right to access, rectify, erase, restrict, or port personal data and to lodge a complaint with a supervisory authority (in Bavaria: BayLDA, Ansbach). Contact <a href="mailto:info@decisionmodels.io">info@decisionmodels.io</a>.
        </p>
      </div>
    </section>
  `;
  return renderLayout({
    title: "Privacy & Zero-Retention — RAG Evidence Gate",
    description: "GDPR privacy notice, EU-TEE zero-retention data handling, rate-limit hashing, and DPA/AVV details for RAG Evidence & Citation Gate.",
    canonicalPath: "/privacy",
    bodyHtml,
  });
}

export function renderTermsPage() {
  const bodyHtml = `
    <section class="section">
      <div class="container prose">
        <h1>RAG Gate Additional Terms &amp; DPA Notice (<code>RAG-GATE-1.0</code>)</h1>
        <p><em>Effective: 28 December 2026</em></p>

        <h2>1. Scope, Governing Agreements &amp; DPA Formation</h2>
        <p>
          RAG Evidence &amp; Citation Gate (<code>evidence.decisionmodels.io</code>) is provided by <strong>productivity-boost.com Betriebs UG (haftungsbeschränkt) &amp; Co. KG</strong>.
          For Hosted Pro Workspace subscriptions (B2B only), these Additional Terms (<code>RAG-GATE-1.0</code>) incorporate by reference the <a href="https://decisionmodels.io/legal/terms" target="_blank" rel="noopener">Decision Models Terms of Service</a> (German version prevails) and the <a href="https://decisionmodels.io/legal/dpa" target="_blank" rel="noopener">Decision Models Data Processing Agreement (DM-DPA-1.4, GDPR Art. 28)</a>.
        </p>
        <p>
          <strong>How acceptance is recorded for this hosted app:</strong> When a business customer ticks the acceptance box prior to Stripe Checkout and completes payment, the acceptance of <code>RAG-GATE-1.0</code> and <code>DM-DPA-1.4</code> is stored with the UTC timestamp, Stripe Customer ID, and Stripe Subscription ID (serving as the standalone-app contract formation record alongside Decision Models dashboard acceptance).
        </p>

        <h2>2. Decision-Support Classification (Important Limitation)</h2>
        <ul>
          <li><strong>Passage Entailment Only, Not World Truth:</strong> The gate evaluates whether drafted claims are supported by, contradicted by, or unsupported by the source passages supplied in the request. A grounded claim derived from an outdated or incorrect source document remains factually wrong.</li>
          <li><strong>Human Final Decision Required:</strong> RAG Evidence Gate is an engineering decision-support and quality-assurance gate. It must not be used as the sole automated basis for legally binding decisions or consumer exclusions without human review.</li>
        </ul>

        <h2>3. Free Online Checker &amp; Hosted Pro Workspace</h2>
        <ul>
          <li><strong>Free Online Checker:</strong> Provided as-is with up to 20 free EU-TEE checks per day per IP without registration, strictly for synthetic, public, or redacted test text (max 12 sentences per check).</li>
          <li><strong>Hosted Pro Workspace (€49/month net):</strong> B2B monthly subscription via Stripe Checkout including 50,000 hosted EU-TEE checks per Stripe billing month (max 12 sentences per check). The quota resets automatically at each Stripe subscription billing period boundary; unused checks do not roll over. API access tracks active Stripe subscription status and deactivates automatically if a subscription is cancelled or expires. Cancel anytime via Stripe or by emailing <a href="mailto:info@decisionmodels.io">info@decisionmodels.io</a>.</li>
          <li><strong>EU-TEE Capacity:</strong> <code>reax-1.5</code> executes only on attested EU-TEE nodes. If capacity is temporarily saturated, requests return an unbilled HTTP <code>503</code> rather than falling back to non-TEE hardware.</li>
        </ul>

        <h2>4. Open-Source SDK</h2>
        <p>
          The <code>dm-rag-gate</code> Python and TypeScript packages on <a href="https://github.com/decisionmodels/dm-rag-gate" target="_blank" rel="noopener">GitHub</a> are released under the MIT License.
        </p>
      </div>
    </section>
  `;
  return renderLayout({
    title: "Terms & DPA / AVV — RAG Evidence Gate",
    description: "RAG Gate Additional Terms (RAG-GATE-1.0), B2B subscription conditions, GDPR DPA formation (DM-DPA-1.4), and decision-support limitations.",
    canonicalPath: "/terms",
    bodyHtml,
  });
}
