import assert from "node:assert/strict";
import test from "node:test";
import { checkDeterministicCitations, splitSentences } from "./index.mjs";

test("TS SDK splitSentences handles decimals, abbreviations, and German dates", () => {
  const s = splitSentences("Pro costs EUR 49.00 (e.g. 50,000 checks). Am 14. Januar gilt die Frist! Unused checks do not roll over.");
  assert.equal(s.length, 3);
});

test("TS SDK checkDeterministicCitations catches missing URLs and invalid bracket refs", () => {
  const r = checkDeterministicCitations("See [2] and https://missing.example.com", ["Only [1] exists."]);
  assert.equal(r.passed, false);
  assert.deepEqual(r.invalid_bracket_refs, [2]);
  assert.equal(r.missing_urls.length, 1);
});
