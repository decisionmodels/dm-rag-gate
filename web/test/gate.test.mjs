import assert from "node:assert/strict";
import test from "node:test";
import http from "node:http";

import { checkDeterministicCitations, runEvidenceGate, splitSentences } from "../lib/gate.mjs";
import { createApp } from "../server.mjs";

test("splitSentences preserves abbreviations, decimals, and German ordinal dates", () => {
  const text =
    "Pro costs EUR 49.00 per month (e.g. for 50,000 checks). Am 14. Januar 2027 gilt die Frist! Unused checks do not roll over.";
  const sents = splitSentences(text);
  assert.equal(sents.length, 3);
  assert.match(sents[0], /49\.00.*e\.g\./);
  assert.match(sents[1], /14\. Januar 2027/);
  assert.equal(sents[2], "Unused checks do not roll over.");
});

test("checkDeterministicCitations flags missing URLs, invalid [n] refs, and unmatched quotes", () => {
  const res = checkDeterministicCitations(
    'See https://fake.example.com and [3] where it says "this exact sentence does not exist anywhere".',
    ["Only one passage at https://decisionmodels.io exists."]
  );
  assert.equal(res.passed, false);
  assert.equal(res.missing_urls.length, 1);
  assert.deepEqual(res.invalid_bracket_refs, [3]);
  assert.equal(res.unmatched_quotes.length, 1);
});

test("runEvidenceGate batches up to 3 claims per call and escalates contradicted claims", async () => {
  let calls = 0;
  const fakeFetch = async (_url, init) => {
    calls += 1;
    const body = JSON.parse(init.body);
    assert.equal(body.model, "reax-1.5");
    assert.equal(init.headers["S1-Region"], "eu");
    const answers = {};
    for (const qid of Object.keys(body.questions)) {
      if (qid === "c2") {
        answers[qid] = {
          type: "choice",
          choice: "contradicted",
          confidence: 0.91,
          probabilities: { supported: 0.04, contradicted: 0.91, unsupported: 0.05 },
        };
      } else {
        answers[qid] = {
          type: "choice",
          choice: "supported",
          confidence: 0.94,
          probabilities: { supported: 0.94, contradicted: 0.02, unsupported: 0.04 },
        };
      }
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        id: "dec_test_1",
        model: "reax-1.5",
        model_version: "reax-1.5-20261223",
        tier: "eu",
        usage: { input_tokens: 210, output_tokens: 0, decisions: Object.keys(answers).length },
        answers,
      }),
    };
  };

  const out = await runEvidenceGate({
    passages: ["Pro costs EUR 49/mo net. Unused checks do not roll over."],
    answer: "Pro costs EUR 49/mo net. Unused checks roll over for 90 days.",
    apiKey: "s1_test_dummy",
    fetchImpl: fakeFetch,
  });

  assert.equal(calls, 1);
  assert.equal(out.decision, "escalate");
  assert.equal(out.tee_attested, true);
  assert.equal(out.claims.length, 2);
  assert.equal(out.claims[0].action, "send");
  assert.equal(out.claims[1].action, "escalate");
});

test("SSR routes, SEO metadata, sitemap, robots, and healthz respond cleanly", async () => {
  const app = createApp({ dmApiKey: "", stripeSecretKey: "", evalData: null });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}`;

  try {
    const routes = [
      "/",
      "/patronus-lynx-alternative",
      "/rag-hallucination-check-api",
      "/vs-aws-bedrock-groundedness",
      "/langchain-citation-gate",
      "/pro",
      "/impressum",
      "/privacy",
      "/terms",
      "/sitemap.xml",
      "/robots.txt",
      "/healthz",
    ];
    for (const r of routes) {
      const resp = await fetch(`${base}${r}`, { headers: { "X-Internal-Test": "1" } });
      assert.equal(resp.status, 200, `Expected 200 for ${r}`);
      const text = await resp.text();
      if (r === "/") {
        assert.match(text, /application\/ld\+json/);
        assert.match(text, /SoftwareApplication/);
        assert.match(text, /FAQPage/);
        assert.match(text, /DE296812612/);
        assert.match(text, /Verify Citations in EU-TEE/);
      }
      if (r === "/sitemap.xml") {
        assert.match(text, /patronus-lynx-alternative/);
        assert.match(text, /vs-aws-bedrock-groundedness/);
      }
    }

    // Input validation on /api/check without server key returns 503 (never fake mock!)
    const noKeyResp = await fetch(`${base}/api/check`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Internal-Test": "1" },
      body: JSON.stringify({ passages: ["hello"], answer: "hello world." }),
    });
    assert.equal(noKeyResp.status, 503);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
