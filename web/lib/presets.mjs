export const PRESETS = [
  {
    id: "support-faq",
    label: "Support FAQ (Billing)",
    badge: "Catches price & rollover hallucination",
    passages:
      "Pro workspaces cost EUR 49 per month excluding VAT and include 50,000 monthly verification checks. Subscriptions renew monthly and can be cancelled anytime before the next billing cycle from Billing Settings.\n---\nUnused monthly checks do not roll over to the following month. Overage checks beyond the included allowance are billed at EUR 1.00 per 1,000 checks. Annual invoicing is available via SEPA bank transfer payable within 14 calendar days.",
    answer:
      "The Pro workspace costs EUR 49 per month excluding VAT and includes 50,000 checks. Unused checks automatically roll over for up to 90 days so your team never loses quota. You also get a dedicated 24/7 phone support hotline included at no extra cost.",
  },
  {
    id: "saas-docs",
    label: "SaaS API Docs (EU-TEE)",
    badge: "Catches non-TEE fallback & SLA invention",
    passages:
      "POST /v1/systemone accepts model 'reax-1.5' with header 'S1-Region: eu'. Up to 3 named questions can be evaluated together in a single model call up to 28,672 estimated input tokens.\n---\nreax-1.5 runs exclusively on attested EU Trusted Execution Environment nodes (AMD SEV-SNP and NVIDIA Confidential Computing). When no attested node is free, the API returns HTTP 503 capacity_limit without billing and without falling back to non-TEE hardware.",
    answer:
      "You can evaluate up to 3 named questions in a single POST /v1/systemone call to reax-1.5 with the S1-Region: eu header. If EU TEE nodes are saturated, the gateway automatically fails over to US GPU clusters to guarantee a 99.99% uptime SLA.",
  },
  {
    id: "widerruf-de",
    label: "Widerrufsbelehrung (DE)",
    badge: "Erkennt falsche Frist & Retourenkosten",
    passages:
      "Verbraucher haben das Recht, binnen vierzehn Tagen ohne Angabe von Gründen diesen Vertrag zu widerrufen. Die Widerrufsfrist beträgt vierzehn Tage ab dem Tag, an dem Sie oder ein von Ihnen benannter Dritter die letzte Ware in Besitz genommen haben.\n---\nSie tragen die unmittelbaren Kosten der Rücksendung der Waren. Für Rückzahlungen verwenden wir dasselbe Zahlungsmittel, das Sie bei der ursprünglichen Transaktion eingesetzt haben.",
    answer:
      "Als Verbraucher können Sie den Vertrag ohne Angabe von Gründen widerrufen, und die Erstattung erfolgt über das ursprüngliche Zahlungsmittel. Sie haben dafür 30 Tage Zeit ab Bestelldatum und erhalten automatisch ein kostenloses DHL-Retourenlabel auf unsere Kosten.",
  },
];
