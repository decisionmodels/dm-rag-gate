# `@decisionmodels/rag-gate`

Zero-dependency TypeScript/JavaScript SDK for the **Decision Models RAG Evidence & Citation Gate** (`reax-1.5`, EU-TEE).

```ts
import { checkRagEvidence } from "@decisionmodels/rag-gate";

const res = await checkRagEvidence({
  answer: draftedAnswer,
  passages: retrievedPassages,
  supportThreshold: 0.72,
});
// res.decision -> "send" | "regenerate" | "escalate"
```

Live demo & hosted Pro workspace: [https://evidence.decisionmodels.io](https://evidence.decisionmodels.io).
