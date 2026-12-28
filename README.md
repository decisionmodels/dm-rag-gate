# RAG Evidence & Citation Gate (`dm-rag-gate`)

Verify drafted RAG and customer-support bot answers sentence-by-sentence against retrieved source passages inside an attested **EU Trusted Execution Environment (`reax-1.5`)** — returning typed-decision `supported`, `contradicted`, and `unsupported` probabilities plus a direct `send` / `regenerate` / `escalate` gate decision.

- **Live Online Checker (20 free checks/day, no login):** [https://evidence.decisionmodels.io](https://evidence.decisionmodels.io)
- **Patronus Lynx Migration Guide:** [https://evidence.decisionmodels.io/patronus-lynx-alternative](https://evidence.decisionmodels.io/patronus-lynx-alternative)
- **LangChain & LlamaIndex Recipe:** [https://evidence.decisionmodels.io/langchain-citation-gate](https://evidence.decisionmodels.io/langchain-citation-gate)
- **Hosted Pro Workspace (€49/mo net, 50K checks):** [https://evidence.decisionmodels.io/pro](https://evidence.decisionmodels.io/pro)

## Why `dm-rag-gate`?

- **Patronus Lynx replacement:** Patronus retired its hosted evaluation platform and Lynx product. `dm-rag-gate` is a drop-in MIT-licensed replacement backed by Decision Models `reax-1.5`.
- **Attested EU-TEE & Zero Retention:** Runs exclusively on AMD SEV-SNP + NVIDIA Confidential Computing nodes in the EU (`S1-Region: eu`) with zero content logging, no non-TEE fallback, and GDPR Art. 28 DPA/AVV.
- **Deterministic + Typed-Decision Scoring:** Combines deterministic code checks (URL existence, `[n]` citation bounds, verbatim quotes) with up to 3 claims per `reax-1.5` forward pass ($0.041 / 1M input tokens, output free).
- **Zero-dependency Python & TypeScript SDKs.**

## Quickstart (Python)

```bash
pip install git+https://github.com/decisionmodels/dm-rag-gate.git
export DECISIONMODELS_API_KEY="s1_live_..."
```

```python
from dm_rag_gate import check_answer

res = check_answer(
    passages=[
        "Pro workspaces cost EUR 49/month excluding VAT for 50,000 checks. Unused checks do not roll over."
    ],
    answer="Pro costs EUR 49/month net. Unused checks automatically roll over for 90 days.",
    support_threshold=0.72,
)

print(res.decision)  # "escalate"
print(res.reason)
for claim in res.claims:
    print(claim.label, claim.probabilities, claim.sentence)
```

## LangChain LCEL & LlamaIndex

```python
from langchain_core.runnables import RunnableLambda
from dm_rag_gate import langchain_citation_gate

verified_chain = rag_chain | RunnableLambda(langchain_citation_gate(support_threshold=0.72))
```

```python
from dm_rag_gate import llamaindex_verify_response

gate = llamaindex_verify_response(query_engine.query("What is the refund policy?"))
```

## TypeScript / Node.js (`ts/`)

```bash
npm install github:decisionmodels/dm-rag-gate
```

```ts
import { checkRagEvidence } from "@decisionmodels/rag-gate";

const res = await checkRagEvidence({
  answer: draftedAnswer,
  passages: retrievedPassages,
  supportThreshold: 0.72,
});
```

## Reproducible 50-Case Evaluation (`eval/`)

`eval/dataset_50.json` contains 50 bilingual (English + German) support, SaaS billing, API docs, e-commerce withdrawal, and GDPR cases (25 faithfully supported / 25 ungrounded or contradicted).

**Measured live on 2026-12-28 (`reax-1.5` EU-TEE, `support_threshold=0.72`, `contradiction_threshold=0.35`):**

| Metric | `dm-rag-gate` (`reax-1.5` EU-TEE) | Lexical Baseline |
| --- | ---: | ---: |
| Ungrounded / contradicted caught | **25 / 25 (100.0%)** | 25 / 25 (100.0%) |
| Supported answers passed (`send`) | **25 / 25 (100.0%)** | 21 / 25 (84.0%) |
| Overall accuracy | **50 / 50 (100.0%)** | 46 / 50 (92.0%) |
| End-to-end latency (p50 / p95) | **506 ms / 661 ms** | — |
| Avg input tokens / check | **353.8** (~$0.0145 / €0.0127 per 1,000 checks) | — |

```bash
DECISIONMODELS_API_KEY="s1_live_..." python3 eval/run_eval.py
```

Full per-case receipts are committed in [`eval/results.json`](eval/results.json).

## License

MIT License — Decision Models (`productivity-boost.com Betriebs UG (haftungsbeschränkt) & Co. KG`, Passau, Germany).

### Hosted Pro storage

The production web process requires `DATABASE_URL` for PostgreSQL and creates
its workspace table at startup. The table stores subscription metadata,
acceptance versions, usage counters and token hashes. It stores no passages or
answers. Use a disposable PostgreSQL database when running the workspace tests.

```sh
cd web
npm ci
# Set DATABASE_URL to a disposable database before running the full suite.
npm test
```
