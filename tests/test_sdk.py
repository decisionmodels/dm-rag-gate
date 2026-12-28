"""Unit tests for the dm-rag-gate Python SDK (offline, no network required)."""

import json
import unittest
from unittest.mock import MagicMock, patch

from dm_rag_gate import (
    GateConfig,
    RagEvidenceGate,
    check_deterministic_citations,
    langchain_citation_gate,
    split_sentences,
)


class TestRagGateSdk(unittest.TestCase):
    def test_split_sentences(self):
        text = "Pro costs EUR 49.00 (e.g. for 50,000 checks). Am 14. Januar gilt die Frist! Unused checks do not roll over."
        sents = split_sentences(text)
        self.assertEqual(len(sents), 3)
        self.assertIn("49.00", sents[0])
        self.assertIn("14. Januar", sents[1])
        self.assertEqual(sents[2], "Unused checks do not roll over.")

    def test_deterministic_citations(self):
        ok = check_deterministic_citations(
            'According to [1], "EUR 49 per month" is listed at https://evidence.decisionmodels.io.',
            ["Pro costs EUR 49 per month at https://evidence.decisionmodels.io."],
        )
        self.assertTrue(ok["passed"])

        bad = check_deterministic_citations(
            'See [2] and https://invented.example.com for "completely fabricated quote text".',
            ["Only one passage here."],
        )
        self.assertFalse(bad["passed"])
        self.assertEqual(bad["invalid_bracket_refs"], [2])
        self.assertEqual(len(bad["missing_urls"]), 1)
        self.assertEqual(len(bad["unmatched_quotes"]), 1)

    def test_gate_batches_and_escalates(self):
        mock_payload = {
            "id": "dec_py_1",
            "model": "reax-1.5",
            "model_version": "reax-1.5",
            "tier": "eu",
            "usage": {"input_tokens": 180, "output_tokens": 0, "decisions": 2},
            "answers": {
                "c1": {
                    "type": "choice",
                    "choice": "supported",
                    "confidence": 0.96,
                    "probabilities": {"supported": 0.96, "contradicted": 0.02, "unsupported": 0.02},
                },
                "c2": {
                    "type": "choice",
                    "choice": "contradicted",
                    "confidence": 0.93,
                    "probabilities": {"supported": 0.02, "contradicted": 0.93, "unsupported": 0.05},
                },
            },
        }
        mock_resp = MagicMock()
        mock_resp.read.return_value = json.dumps(mock_payload).encode("utf-8")
        mock_resp.__enter__.return_value = mock_resp
        mock_resp.__exit__.return_value = False

        with patch("urllib.request.urlopen", return_value=mock_resp) as m_open:
            gate = RagEvidenceGate(GateConfig(api_key="s1_test_dummy"))
            res = gate.check(
                answer="Pro costs EUR 49/mo net. Unused checks roll over for 90 days.",
                passages=["Pro costs EUR 49/mo net. Unused checks do not roll over."],
            )
            self.assertEqual(m_open.call_count, 1)
            self.assertEqual(res.decision, "escalate")
            self.assertTrue(res.tee_attested)
            self.assertEqual(len(res.claims), 2)

            # LangChain wrapper test
            lc = langchain_citation_gate(api_key="s1_test_dummy")
            out = lc(
                {
                    "answer": "Pro costs EUR 49/mo net. Unused checks roll over for 90 days.",
                    "context": ["Pro costs EUR 49/mo net. Unused checks do not roll over."],
                }
            )
            self.assertEqual(out["decision"], "escalate")


if __name__ == "__main__":
    unittest.main()
