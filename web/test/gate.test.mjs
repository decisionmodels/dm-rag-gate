import assert from "node:assert/strict";
import test from "node:test";
import http from "node:http";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { once } from "node:events";

import { checkDeterministicCitations, runEvidenceGate, splitSentences } from "../lib/gate.mjs";
import {
  applySubscriptionLifecycleUpdate,
  importLegacyProStore,
  initializeProStore,
  provisionWorkspaceForSession,
  recordProUsage,
  refundProUsage,
  verifyProToken,
} from "../lib/proStore.mjs";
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
      "/assets/og-card.png",
    ];
    for (const r of routes) {
      const resp = await fetch(`${base}${r}`, { headers: { "X-Internal-Test": "1" } });
      assert.equal(resp.status, 200, `Expected 200 for ${r}`);
      if (r === "/assets/og-card.png") continue;
      const text = await resp.text();
      if (r === "/") {
        assert.match(text, /application\/ld\+json/);
        assert.match(text, /og:image/);
        assert.match(text, /SoftwareApplication/);
        assert.match(text, /FAQPage/);
        assert.match(text, /DE296812612/);
        assert.match(text, /Verify Citations in EU-TEE/);
        // M2: error container must appear BEFORE the hidden result panel
        assert.ok(text.indexOf('id="checker-error"') < text.indexOf('id="result-panel"'));
      }
      if (r === "/pro") {
        assert.match(text, /SoftwareApplication/);
        assert.match(text, /<h2>What you get immediately after checkout<\/h2>/);
      }
      if (r === "/sitemap.xml") {
        assert.match(text, /patronus-lynx-alternative/);
        assert.match(text, /vs-aws-bedrock-groundedness/);
      }
    }

    // m7: Invalid input returns 400 BEFORE consuming free quota
    const badResp = await fetch(`${base}/api/check`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Internal-Test": "1" },
      body: JSON.stringify({ passages: ["hello"], answer: "" }),
    });
    assert.equal(badResp.status, 400);
    assert.equal(badResp.headers.get("x-ratelimit-remaining"), null);

    // Input validation on /api/check without server key returns 503 (never fake mock!)
    const noKeyResp = await fetch(`${base}/api/check`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Internal-Test": "1" },
      body: JSON.stringify({ passages: ["hello"], answer: "hello world." }),
    });
    assert.equal(noKeyResp.status, 503);

    // >12 sentences rejected with 400 (never silently truncated and approved)
    const manySentences = Array.from({ length: 14 }, (_, i) => `Claim number ${i + 1} is stated clearly.`).join(" ");
    await assert.rejects(
      () => runEvidenceGate({ passages: ["source"], answer: manySentences, apiKey: "s1_test_dummy" }),
      (err) => err.status === 400 && err.code === "too_many_sentences"
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("M7 proStore enforces Stripe subscription deactivation and billing-period quota rollover", {
  skip: !process.env.DATABASE_URL && "Set DATABASE_URL to a disposable PostgreSQL database",
}, async () => {
  await initializeProStore();
  const p1Start = 1760000000;
  const p1End = p1Start + 30 * 86400;
  const prov = await provisionWorkspaceForSession({
    sessionId: `cs_test_unit_${Date.now()}`,
    customerId: "cus_test_1",
    subscriptionId: `sub_test_unit_${Date.now()}`,
    periodStart: p1Start,
    periodEnd: p1End,
    subscriptionStatus: "active",
  });
  const token = prov.raw_token;
  const subId = prov.workspace.stripe_subscription_id;

  // Active check passes and increments period usage
  const v1 = await verifyProToken(token, { nowMs: (p1Start + 100) * 1000 });
  assert.equal(v1.ok, true);
  const used = await recordProUsage(v1.workspace);
  assert.equal(used.workspace.used_in_period, 1);
  await refundProUsage(used.workspace);
  assert.equal((await verifyProToken(token)).workspace.used_in_period, 0);

  // Period rollover resets usage to 0
  const p2Start = p1End;
  const p2End = p2Start + 30 * 86400;
  await applySubscriptionLifecycleUpdate({ subscriptionId: subId, status: "active", periodStart: p2Start, periodEnd: p2End });
  const v2 = await verifyProToken(token, { nowMs: (p2Start + 100) * 1000 });
  assert.equal(v2.ok, true);
  assert.equal(v2.workspace.used_in_period, 0);

  // Cancellation immediately deactivates token
  await applySubscriptionLifecycleUpdate({ subscriptionId: subId, status: "canceled", periodStart: p2Start, periodEnd: p2End });
  const v3 = await verifyProToken(token, { nowMs: (p2Start + 200) * 1000 });
  assert.equal(v3.ok, false);
  assert.equal(v3.status, 402);
  assert.equal(v3.reason, "subscription_inactive");
  await applySubscriptionLifecycleUpdate({ subscriptionId: subId, status: "active", periodStart: p2Start });
  assert.equal((await verifyProToken(token)).status, 402);
});

test("Webhook-before-success-redirect preserves one-time token reveal", {
  skip: !process.env.DATABASE_URL && "Set DATABASE_URL to a disposable PostgreSQL database",
}, async () => {
  await initializeProStore();
  const sid = `cs_test_webhook_first_${Date.now()}`;
  const subId = `sub_test_wf_${Date.now()}`;
  // 1. Webhook arrives first with deferReveal=true
  const whProv = await provisionWorkspaceForSession({
    sessionId: sid,
    customerId: "cus_wf_1",
    subscriptionId: subId,
    deferReveal: true,
  });
  assert.equal(whProv.existing, false);
  assert.equal(whProv.raw_token, null);

  // 2. The success page issues the token once.
  const page1 = await provisionWorkspaceForSession({
    sessionId: sid,
    customerId: "cus_wf_1",
    subscriptionId: subId,
    deferReveal: false,
  });
  assert.equal(page1.existing, true);
  assert.match(page1.raw_token || "", /^rg_pro_/);

  // 3. Token works for authentication
  const check = await verifyProToken(page1.raw_token);
  assert.equal(check.ok, true);

  // 4. Reloading /checkout/success never reveals the token a second time
  const page2 = await provisionWorkspaceForSession({
    sessionId: sid,
    customerId: "cus_wf_1",
    subscriptionId: subId,
    deferReveal: false,
  });
  assert.equal(page2.raw_token, null);
  const concurrent = { sessionId: sid + "_parallel", subscriptionId: subId + "_parallel" };
  const reveals = await Promise.all([
    provisionWorkspaceForSession({ ...concurrent, deferReveal: true }),
    provisionWorkspaceForSession(concurrent),
    provisionWorkspaceForSession(concurrent),
  ]);
  assert.equal(reveals.filter(({ raw_token }) => raw_token).length, 1);
});

test("Legacy token and quota survive import and concurrent checks through separate processes", {
  skip: !process.env.DATABASE_URL && "Set DATABASE_URL to a disposable PostgreSQL database",
}, async () => {
  await initializeProStore();
  const issue = await provisionWorkspaceForSession({
    sessionId: `cs_test_legacy_seed_${Date.now()}`,
    subscriptionId: `sub_test_legacy_seed_${Date.now()}`,
  });
  const legacy = {
    ...issue.workspace,
    workspace_id: issue.workspace.workspace_id + "_legacy",
    stripe_session_id: issue.workspace.stripe_session_id + "_legacy",
    stripe_subscription_id: issue.workspace.stripe_subscription_id + "_legacy",
    monthly_quota: 15,
  };
  // Only a token hash enters the import. The original seed row uses a different token.
  const token = issue.raw_token + "_legacy";
  legacy.token_hash = createHash("sha256").update(token).digest("hex");
  const snapshot = {
    by_token_hash: { [legacy.token_hash]: { ...legacy, used_in_period: 12 } },
    by_workspace: { [legacy.workspace_id]: { ...legacy, used_in_period: 9 } },
  };
  assert.equal(await importLegacyProStore(snapshot), 1);
  assert.equal(await importLegacyProStore(snapshot), 0);
  assert.equal((await verifyProToken(token)).workspace.used_in_period, 12);

  const runCheck = async () => {
    const child = spawn(process.execPath, ["--input-type=module", "-e", `
      import assert from "node:assert/strict";
      import { verifyProToken, recordProUsage } from "./lib/proStore.mjs";
      let token = "";
      for await (const chunk of process.stdin) token += chunk;
      const verified = await verifyProToken(token);
      assert.equal(verified.ok, true);
      assert.equal((await recordProUsage(verified.workspace)).ok, true);
    `], { cwd: new URL("..", import.meta.url), stdio: ["pipe", "ignore", "inherit"] });
    const exited = once(child, "exit");
    child.stdin.end(token);
    assert.deepEqual(await exited, [0, null]);
  };
  await runCheck();
  await Promise.all([runCheck(), runCheck()]);
  const exhausted = await verifyProToken(token);
  assert.equal(exhausted.workspace.used_in_period, 15);
  assert.equal(exhausted.status, 429);
  assert.equal((await recordProUsage(exhausted.workspace)).status, 429);
});

test("Paid Stripe return activates a workspace and reveals the bearer only once", {
  skip: !process.env.DATABASE_URL && "Set DATABASE_URL to a disposable PostgreSQL database",
}, async () => {
  await initializeProStore();
  const suffix = Date.now();
  const sessionId = `cs_test_stripe_return_${suffix}`;
  const start = Math.floor(Date.now() / 1000);
  const subscription = {
    id: `sub_test_stripe_return_${suffix}`,
    status: "active",
    items: { data: [{ current_period_start: start, current_period_end: start + 86400 }] },
  };
  const stripeClient = {
    checkout: { sessions: { retrieve: async (id) => {
      assert.equal(id, sessionId);
      return {
        id,
        customer: "cus_test_stripe_return",
        metadata: { app: "dm-rag-evidence" },
        mode: "subscription",
        status: "complete",
        payment_status: "paid",
        subscription,
      };
    } } },
  };
  const server = http.createServer(createApp({ stripeClient, dmApiKey: "", evalData: null }));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const url = `${base}/checkout/success?session_id=${sessionId}`;

  try {
    const first = await fetch(url);
    assert.equal(first.status, 200);
    assert.equal(first.headers.get("cache-control"), "no-store");
    const match = (await first.text()).match(/rg_pro_[a-f0-9]{48}/);
    assert.ok(match);
    assert.equal((await verifyProToken(match[0])).ok, true);

    const retry = await fetch(url);
    assert.equal(retry.status, 200);
    assert.doesNotMatch(await retry.text(), /rg_pro_[a-f0-9]{48}/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
