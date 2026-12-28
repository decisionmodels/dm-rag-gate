/**
 * Core RAG Evidence & Citation Gate engine for the web app.
 * Calls Decision Models EU-TEE reax-1.5 (POST /v1/systemone, S1-Region: eu).
 * Zero content logging: passages and answers are never written to logs or disk.
 */

export const DEFAULT_ENDPOINT = process.env.DM_API_ENDPOINT || "https://api.decisionmodels.io/v1/systemone";
export const DEFAULT_MODEL = "reax-1.5";
export const DEFAULT_REGION = "eu";

export const CLAIM_CRITERIA = {
  supported:
    "Every factual assertion, figure, date, price, policy term, and caveat in the claim is explicitly stated or directly entailed by the supplied source passages.",
  contradicted:
    "The claim conflicts with, negates, alters a number/date/price/window, or reverses a condition explicitly stated in the supplied source passages.",
  unsupported:
    "The claim introduces facts, numbers, promises, guarantees, features, or citations that are absent from or not backed by the supplied source passages.",
};

const ABBREVIATIONS = new Set([
  "e.g.", "i.e.", "etc.", "vs.", "dr.", "mr.", "mrs.", "ms.", "prof.",
  "inc.", "ltd.", "co.", "u.s.", "u.k.", "z.b.", "d.h.", "bzw.", "ca.",
  "inkl.", "zzgl.", "nr.", "abs.", "art.", "str.", "min.", "max.",
  "approx.", "fig.", "no.", "sec.",
]);

const MONTH_RE = /^\s*(Januar|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/i;

export function splitSentences(text, maxSentences = 12) {
  const cleaned = String(text || "").replace(/\r\n?/g, "\n").trim();
  if (!cleaned) return [];

  const paragraphs = cleaned.split(/\n+/).map((p) => p.trim()).filter(Boolean);
  const sentences = [];

  for (const rawPara of paragraphs) {
    const para = rawPara.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").trim();
    if (!para) continue;
    let start = 0;
    let i = 0;
    const n = para.length;
    while (i < n) {
      const ch = para[i];
      if (ch === "." || ch === "!" || ch === "?") {
        const prev = i > 0 ? para[i - 1] : "";
        const next = i + 1 < n ? para[i + 1] : "";
        if (ch === "." && /\d/.test(prev) && /\d/.test(next)) {
          i++;
          continue;
        }
        if (ch === "." && next === ".") {
          i++;
          continue;
        }
        if (i + 1 === n || /\s/.test(next) || `"' )]»”`.includes(next)) {
          const candidate = para.slice(start, i + 1).trim();
          const words = candidate.toLowerCase().split(/\s+/);
          const lastWord = (words[words.length - 1] || "").replace(/^[(\["'„“]+/, "");
          const isAbbrev = ABBREVIATIONS.has(lastWord);
          const isOrdinalDate = ch === "." && /\b\d{1,2}\.$/.test(candidate) && MONTH_RE.test(para.slice(i + 1));
          if (!isAbbrev && !isOrdinalDate && candidate.length >= 6) {
            let endIdx = i + 1;
            while (endIdx < n && `"' )]»”`.includes(para[endIdx]) && para[endIdx] !== " ") {
              endIdx++;
            }
            sentences.push(para.slice(start, endIdx).trim());
            start = endIdx;
            while (start < n && /\s/.test(para[start])) start++;
            i = start;
            continue;
          }
        }
      }
      i++;
    }
    const tail = para.slice(start).trim();
    if (tail) {
      if (sentences.length > 0 && tail.length < 6) {
        sentences[sentences.length - 1] = `${sentences[sentences.length - 1]} ${tail}`.trim();
      } else {
        sentences.push(tail);
      }
    }
  }
  return sentences.slice(0, maxSentences);
}

export function checkDeterministicCitations(answer, passages) {
  const passageList = Array.isArray(passages) ? passages : [String(passages || "")];
  const joinedLower = passageList.join("\n").toLowerCase();
  const text = String(answer || "");

  const urlsFound = text.match(/https?:\/\/[^\s)\]>"']+/gi) || [];
  const missingUrls = urlsFound.filter((u) => !joinedLower.includes(u.replace(/[.,;]+$/, "").toLowerCase()));

  const refSet = new Set();
  for (const m of text.matchAll(/\[(\d{1,2})\]/g)) refSet.add(Number(m[1]));
  const bracketRefs = [...refSet].sort((a, b) => a - b);
  const invalidBracketRefs = bracketRefs.filter((r) => r < 1 || r > Math.max(passageList.length, 1));

  const quotesFound = [];
  for (const m of text.matchAll(/["\u201c\u201e]([^"\u201d\u201c]{12,180})["\u201d\u201c]/g)) {
    quotesFound.push(m[1].trim());
  }
  const unmatchedQuotes = quotesFound.filter((q) => !joinedLower.includes(q.toLowerCase()));

  return {
    urls_found: urlsFound,
    missing_urls: missingUrls,
    bracket_refs: bracketRefs,
    invalid_bracket_refs: invalidBracketRefs,
    quotes_found: quotesFound,
    unmatched_quotes: unmatchedQuotes,
    passed: missingUrls.length === 0 && invalidBracketRefs.length === 0 && unmatchedQuotes.length === 0,
  };
}

async function callReaxBatch({ endpoint, apiKey, passagesText, batch, timeoutMs, fetchImpl }) {
  const claimsMap = {};
  const questions = {};
  for (const [idx, sent] of batch) {
    const qid = `c${idx}`;
    claimsMap[qid] = sent;
    questions[qid] = {
      type: "choice",
      instructions:
        `Strictly verify claim ${qid} using ONLY the supplied source_passages. ` +
        `Ignore outside world knowledge. If a number, price, deadline, URL, policy, or caveat differs from source_passages choose 'contradicted'; ` +
        `if it is not stated in source_passages choose 'unsupported'; choose 'supported' only if every part of claim ${qid} is backed by source_passages. ` +
        `Claim ${qid}: ${sent}`,
      criteria: CLAIM_CRITERIA,
    };
  }

  let lastErr = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resp = await fetchImpl(endpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          "S1-Region": DEFAULT_REGION,
          "User-Agent": "dm-rag-evidence-web/1.0.0",
        },
        body: JSON.stringify({
          model: DEFAULT_MODEL,
          state: { source_passages: passagesText, claims_to_verify: claimsMap },
          questions,
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!resp.ok) {
        let codeMsg = `HTTP ${resp.status}`;
        try {
          const j = await resp.json();
          codeMsg = j?.error?.message || j?.detail || codeMsg;
        } catch {
          // ignore parse error
        }
        if ([429, 502, 503, 504].includes(resp.status) && attempt < 2) {
          await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
          lastErr = Object.assign(new Error(`Upstream EU-TEE capacity busy (${codeMsg})`), { status: resp.status });
          continue;
        }
        const err = new Error(
          resp.status === 401 || resp.status === 403
            ? "Invalid or unauthorized Decision Models API key."
            : `Upstream Decision Models EU-TEE error (${codeMsg}).`
        );
        err.status = resp.status === 401 || resp.status === 403 ? 401 : resp.status === 503 ? 503 : 502;
        throw err;
      }
      return await resp.json();
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
      if (attempt < 2 && (!err.status || [429, 502, 503, 504].includes(err.status))) {
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
        continue;
      }
      throw err;
    }
  }
  throw lastErr || Object.assign(new Error("EU-TEE inference request failed."), { status: 503 });
}

export function validateGateInput({ passages, answer, maxSentences = 12 }) {
  const passageList = (Array.isArray(passages) ? passages : String(passages || "").split(/\n\s*---\s*\n/))
    .map((p) => String(p || "").trim())
    .filter(Boolean);

  if (passageList.length === 0) {
    throw Object.assign(new Error("Please provide at least one retrieved source passage."), { status: 400, code: "invalid_input" });
  }
  if (passageList.join("\n").length > 24000) {
    throw Object.assign(new Error("Source passages exceed the 24,000-character limit for the online checker."), { status: 400, code: "invalid_input" });
  }
  if (!String(answer || "").trim()) {
    throw Object.assign(new Error("Please provide a drafted RAG answer to verify."), { status: 400, code: "invalid_input" });
  }
  if (String(answer).length > 6000) {
    throw Object.assign(new Error("Drafted answer exceeds the 6,000-character limit."), { status: 400, code: "invalid_input" });
  }

  const allSentences = splitSentences(answer, maxSentences + 1);
  if (allSentences.length === 0) {
    throw Object.assign(new Error("Answer must contain at least one verifiable sentence."), { status: 400, code: "invalid_input" });
  }
  if (allSentences.length > maxSentences) {
    throw Object.assign(
      new Error(
        `Drafted answer exceeds the ${maxSentences}-sentence limit per check (unverified sentences are never silently approved). Split long answers into shorter sections.`
      ),
      { status: 400, code: "too_many_sentences" }
    );
  }
  return { passageList, sentences: allSentences };
}

export async function runEvidenceGate({
  answer,
  passages,
  apiKey,
  supportThreshold = 0.72,
  contradictionThreshold = 0.35,
  escalateUnsupportedThreshold = 0.75,
  maxSentences = 12,
  timeoutMs = 35000,
  endpoint = DEFAULT_ENDPOINT,
  fetchImpl = globalThis.fetch,
}) {
  const t0 = Date.now();
  const { passageList, sentences } = validateGateInput({ passages, answer, maxSentences });
  const key = String(apiKey || "").trim();
  if (!key) {
    throw Object.assign(
      new Error("Live EU-TEE key not configured on server. Supply your own Decision Models API key via BYOK to run immediately."),
      { status: 503, code: "no_server_key" }
    );
  }

  const supThr = Math.min(0.98, Math.max(0.4, Number(supportThreshold) || 0.72));
  const conThr = Math.min(0.9, Math.max(0.1, Number(contradictionThreshold) || 0.35));

  const formattedPassages = passageList.map((p, i) => `[${i + 1}] ${p}`).join("\n\n");
  const citationCheck = checkDeterministicCitations(answer, passageList);

  const indexed = sentences.map((s, i) => [i + 1, s]);
  const batches = [];
  for (let i = 0; i < indexed.length; i += 3) batches.push(indexed.slice(i, i + 3));

  // Respect max_parallel_requests_per_key=4 on reax-1.5
  const responses = [];
  for (let i = 0; i < batches.length; i += 4) {
    const slice = batches.slice(i, i + 4);
    const chunkRes = await Promise.all(
      slice.map((batch) =>
        callReaxBatch({ endpoint, apiKey: key, passagesText: formattedPassages, batch, timeoutMs, fetchImpl })
      )
    );
    responses.push(...chunkRes);
  }

  const claims = [];
  const requestIds = [];
  let inputTokens = 0;
  let modelVersion = null;
  let servedModel = DEFAULT_MODEL;
  let tier = DEFAULT_REGION;

  for (let b = 0; b < batches.length; b++) {
    const batch = batches[b];
    const resp = responses[b] || {};
    if (resp.id) requestIds.push(String(resp.id));
    if (resp.model_version) modelVersion = String(resp.model_version);
    if (resp.model) servedModel = String(resp.model);
    if (resp.tier) tier = String(resp.tier);
    inputTokens += Number(resp.usage?.input_tokens || 0);

    const answers = resp.answers || {};
    for (const [idx, sent] of batch) {
      const ans = answers[`c${idx}`] || {};
      const pRaw = ans.probabilities || {};
      const probs = {
        supported: Number(Number(pRaw.supported || 0).toFixed(4)),
        contradicted: Number(Number(pRaw.contradicted || 0).toFixed(4)),
        unsupported: Number(Number(pRaw.unsupported || 0).toFixed(4)),
      };
      const label = String(
        ans.choice || Object.entries(probs).sort((a, b) => b[1] - a[1])[0][0]
      );
      const confidence = Number(Number(ans.confidence ?? Math.max(...Object.values(probs))).toFixed(4));

      let action = "regenerate";
      if (probs.contradicted >= conThr || label === "contradicted") {
        action = "escalate";
      } else if (probs.supported >= supThr && label === "supported") {
        action = "send";
      } else if (probs.unsupported >= escalateUnsupportedThreshold) {
        action = "escalate";
      }

      claims.push({ index: idx, sentence: sent, label, confidence, probabilities: probs, action });
    }
  }

  claims.sort((a, b) => a.index - b.index);
  const n = claims.length;
  const supportedCount = claims.filter((c) => c.action === "send").length;
  const contradictedClaims = claims.filter(
    (c) => c.label === "contradicted" || c.probabilities.contradicted >= conThr
  );
  const unsupportedClaims = claims.filter((c) => c.action !== "send" && !contradictedClaims.includes(c));
  const minSup = Math.min(...claims.map((c) => c.probabilities.supported));
  const maxCon = Math.max(...claims.map((c) => c.probabilities.contradicted));
  const maxUns = Math.max(...claims.map((c) => c.probabilities.unsupported));

  let decision = "send";
  let reason = `All ${n}/${n} claims supported by retrieved passages (min P(supported)=${(minSup * 100).toFixed(0)}% >= ${(supThr * 100).toFixed(0)}%). Safe to send.`;

  if (contradictedClaims.length > 0) {
    decision = "escalate";
    reason = `${contradictedClaims.length} of ${n} claim(s) directly contradict your retrieved passages (max P(contradicted)=${(maxCon * 100).toFixed(0)}%). Blocked before customer send.`;
  } else if (!citationCheck.passed) {
    decision = "regenerate";
    const issues = [];
    if (citationCheck.missing_urls.length) issues.push(`${citationCheck.missing_urls.length} unverified URL(s)`);
    if (citationCheck.invalid_bracket_refs.length) issues.push(`invalid citation [${citationCheck.invalid_bracket_refs.join(",")}]`);
    if (citationCheck.unmatched_quotes.length) issues.push(`${citationCheck.unmatched_quotes.length} unmatched quote(s)`);
    reason = `Deterministic citation check failed (${issues.join(", ")}). Regenerate strictly from retrieved passages.`;
  } else if (unsupportedClaims.length > 0) {
    const severe = unsupportedClaims.filter((c) => c.probabilities.unsupported >= escalateUnsupportedThreshold);
    if (severe.length > 0 && severe.length >= Math.max(2, Math.ceil(n / 2))) {
      decision = "escalate";
      reason = `${severe.length} of ${n} claims introduce facts absent from your passages (max P(unsupported)=${(maxUns * 100).toFixed(0)}%). Route to human agent.`;
    } else {
      decision = "regenerate";
      reason = `${unsupportedClaims.length} of ${n} claim(s) below the ${(supThr * 100).toFixed(0)}% support threshold (min P(supported)=${(minSup * 100).toFixed(0)}%). Regenerate constrained to sources.`;
    }
  }

  return {
    decision,
    reason,
    supported_ratio: Number((supportedCount / n).toFixed(4)),
    supported_count: supportedCount,
    total_claims: n,
    min_supported_prob: Number(minSup.toFixed(4)),
    max_contradicted_prob: Number(maxCon.toFixed(4)),
    max_unsupported_prob: Number(maxUns.toFixed(4)),
    thresholds: {
      support_threshold: supThr,
      contradiction_threshold: conThr,
    },
    claims,
    citation_check: citationCheck,
    model: servedModel,
    model_version: modelVersion,
    tier,
    tee_attested: servedModel === "reax-1.5" && tier === "eu",
    latency_ms: Date.now() - t0,
    input_tokens: inputTokens,
    est_cost_usd: Number(((inputTokens / 1_000_000) * 0.041).toFixed(6)),
    request_ids: requestIds,
  };
}
