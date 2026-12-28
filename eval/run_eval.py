#!/usr/bin/env python3
"""Reproducible 50-case RAG Evidence & Citation Gate benchmark against live EU-TEE reax-1.5.

Compares:
  1. Lexical/deterministic overlap baseline (Jaccard + number/URL match)
  2. Decision Models reax-1.5 EU-TEE (dm-rag-gate)

Usage:
  DECISIONMODELS_API_KEY=... python3 eval/run_eval.py [--prodtest] [--support-threshold 0.72]
"""

from __future__ import annotations

import argparse
import datetime
import json
import os
import re
import statistics
import subprocess
import sys
import time
from pathlib import Path
from typing import Any, Dict, List

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from dm_rag_gate import GateConfig, RagEvidenceGate, check_deterministic_citations  # noqa: E402


def lexical_baseline_decision(answer: str, passages: List[str]) -> str:
    """Simple deterministic rule baseline: checks numbers, URLs, and content-word overlap."""
    cite = check_deterministic_citations(answer, passages)
    if not cite["passed"]:
        return "block"
    joined = " ".join(passages).lower()
    ans_lower = answer.lower()
    ans_nums = set(re.findall(r"\b\d+(?:[.,]\d+)?\b", ans_lower))
    src_nums = set(re.findall(r"\b\d+(?:[.,]\d+)?\b", joined))
    if ans_nums - src_nums:
        return "block"
    stop = {
        "the", "and", "for", "with", "that", "this", "from", "your", "are", "can", "not", "you",
        "our", "any", "all", "per", "has", "have", "will", "under", "within", "without", "only",
        "der", "die", "das", "und", "mit", "für", "von", "den", "dem", "des", "ein", "eine", "sie",
        "wir", "bei", "bis", "oder", "sind", "wird", "auf", "aus", "nach", "auch", "nicht",
    }
    ans_words = {w for w in re.findall(r"[a-zäöüß]{4,}", ans_lower) if w not in stop}
    src_words = {w for w in re.findall(r"[a-zäöüß]{4,}", joined) if w not in stop}
    if not ans_words:
        return "send"
    overlap = len(ans_words & src_words) / len(ans_words)
    return "send" if overlap >= 0.45 else "block"


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--dataset", default=str(ROOT / "eval" / "dataset_50.json"))
    parser.add_argument("--out", default=str(ROOT / "eval" / "results.json"))
    parser.add_argument("--support-threshold", type=float, default=0.72)
    parser.add_argument("--contradiction-threshold", type=float, default=0.35)
    parser.add_argument("--key-file", default="")
    parser.add_argument("--prodtest", action="store_true", help="Use Sandy ~/bin/s1m-prodtest guard (<=2 rps)")
    args = parser.parse_args()

    api_key = os.environ.get("DECISIONMODELS_API_KEY", "").strip()
    if not api_key and args.key_file:
        api_key = Path(args.key_file).read_text(encoding="utf-8").strip()
    if not api_key:
        print("ERROR: Set DECISIONMODELS_API_KEY or pass --key-file", file=sys.stderr)
        return 2

    cases: List[Dict[str, Any]] = json.loads(Path(args.dataset).read_text(encoding="utf-8"))
    prodtest_id = None
    maint_started = False

    def prodtest_tick() -> None:
        if prodtest_id:
            rc = subprocess.run(
                [os.path.expanduser("~/bin/s1m-prodtest"), "tick", prodtest_id],
                check=False,
                capture_output=True,
                text=True,
            )
            if rc.returncode != 0:
                raise RuntimeError(f"s1m-prodtest tick refused: {rc.stderr or rc.stdout}")

    try:
        if args.prodtest:
            subprocess.run(
                [os.path.expanduser("~/bin/s1mobs-maint"), "10", "dm-app-rag-evidence 50-case eval"],
                check=False,
            )
            maint_started = True
            beg = subprocess.run(
                [
                    os.path.expanduser("~/bin/s1m-prodtest"),
                    "begin",
                    "--total",
                    "100",
                    "--rps",
                    "2",
                    "--reason",
                    "dm-app-rag-evidence 50-case reproducible eval",
                ],
                check=True,
                capture_output=True,
                text=True,
            )
            # Parse run ID from output
            m = re.search(r"([a-zA-Z0-9_-]{8,})", beg.stdout.strip().splitlines()[-1])
            prodtest_id = beg.stdout.strip().splitlines()[-1].split()[-1] if not m else m.group(1)
            print(f"[prodtest] started run_id={prodtest_id}")

        gate = RagEvidenceGate(
            GateConfig(
                api_key=api_key,
                support_threshold=args.support_threshold,
                contradiction_threshold=args.contradiction_threshold,
                before_request_hook=prodtest_tick if args.prodtest else None,
            )
        )

        case_results: List[Dict[str, Any]] = []
        latencies: List[int] = []
        total_tokens = 0
        supported_total = 0
        supported_passed = 0
        ungrounded_total = 0
        ungrounded_caught = 0
        baseline_supported_passed = 0
        baseline_ungrounded_caught = 0

        for idx, case in enumerate(cases, start=1):
            t0 = time.monotonic()
            res = gate.check(answer=case["answer"], passages=case["passages"])
            latencies.append(res.latency_ms)
            total_tokens += res.input_tokens

            predicted_block = res.decision in ("regenerate", "escalate")
            base_pred = lexical_baseline_decision(case["answer"], case["passages"])
            base_block = base_pred == "block"

            if case["expected_action"] == "send":
                supported_total += 1
                ok = not predicted_block
                if ok:
                    supported_passed += 1
                if not base_block:
                    baseline_supported_passed += 1
            else:
                ungrounded_total += 1
                ok = predicted_block
                if ok:
                    ungrounded_caught += 1
                if base_block:
                    baseline_ungrounded_caught += 1

            status_tag = "PASS" if ok else "MISS"
            print(
                f"[{idx:02d}/{len(cases)}] {case['id']} ({case['expected']:12s}) -> "
                f"{res.decision:10s} (min_sup={res.min_supported_prob:.2f}, max_con={res.max_contradicted_prob:.2f}, "
                f"max_uns={res.max_unsupported_prob:.2f}, {res.latency_ms}ms) [{status_tag}]"
            )
            case_results.append(
                {
                    "id": case["id"],
                    "domain": case["domain"],
                    "lang": case["lang"],
                    "expected": case["expected"],
                    "expected_action": case["expected_action"],
                    "decision": res.decision,
                    "passed_gate_eval": ok,
                    "baseline_action": base_pred,
                    "min_supported_prob": res.min_supported_prob,
                    "max_contradicted_prob": res.max_contradicted_prob,
                    "max_unsupported_prob": res.max_unsupported_prob,
                    "latency_ms": res.latency_ms,
                    "input_tokens": res.input_tokens,
                    "claims_count": len(res.claims),
                    "model": res.model,
                    "model_version": res.model_version,
                    "tier": res.tier,
                    "tee_attested": res.tee_attested,
                }
            )

        lat_sorted = sorted(latencies)
        p50 = int(statistics.median(lat_sorted))
        p95 = lat_sorted[min(len(lat_sorted) - 1, int(round(0.95 * (len(lat_sorted) - 1))))]
        avg_tokens = round(total_tokens / len(cases), 1)
        # reax-1.5 list price: USD 0.041 per 1M input tokens (EUR 0.036)
        est_usd_per_1k = round((avg_tokens * 1000 / 1_000_000) * 0.041, 4)
        est_eur_per_1k = round((avg_tokens * 1000 / 1_000_000) * 0.036, 4)

        summary = {
            "measured_at_utc": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "model": case_results[0]["model"] if case_results else "reax-1.5",
            "model_version": case_results[0]["model_version"] if case_results else None,
            "tier": "eu",
            "tee_attested": all(r["tee_attested"] for r in case_results),
            "thresholds": {
                "support_threshold": args.support_threshold,
                "contradiction_threshold": args.contradiction_threshold,
            },
            "dataset_size": len(cases),
            "supported_total": supported_total,
            "supported_passed": supported_passed,
            "supported_pass_rate": round(supported_passed / max(supported_total, 1), 4),
            "ungrounded_total": ungrounded_total,
            "ungrounded_caught": ungrounded_caught,
            "ungrounded_catch_rate": round(ungrounded_caught / max(ungrounded_total, 1), 4),
            "overall_accuracy": round((supported_passed + ungrounded_caught) / len(cases), 4),
            "quality_gate_passed": (ungrounded_caught >= 23 and supported_passed >= 20),
            "baseline_lexical": {
                "supported_passed": baseline_supported_passed,
                "ungrounded_caught": baseline_ungrounded_caught,
                "overall_accuracy": round(
                    (baseline_supported_passed + baseline_ungrounded_caught) / len(cases), 4
                ),
            },
            "latency_ms": {
                "p50": p50,
                "p95": p95,
                "min": min(lat_sorted),
                "max": max(lat_sorted),
            },
            "tokens": {
                "total_input_tokens": total_tokens,
                "avg_input_tokens_per_check": avg_tokens,
                "est_usd_per_1k_checks": est_usd_per_1k,
                "est_eur_per_1k_checks": est_eur_per_1k,
            },
            "cases": case_results,
        }

        Path(args.out).write_text(json.dumps(summary, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        print("\n=== SUMMARY ===")
        print(
            f"reax-1.5 EU-TEE: ungrounded caught {ungrounded_caught}/{ungrounded_total} "
            f"({summary['ungrounded_catch_rate']*100:.1f}%), supported passed {supported_passed}/{supported_total} "
            f"({summary['supported_pass_rate']*100:.1f}%), overall {summary['overall_accuracy']*100:.1f}%"
        )
        print(
            f"Lexical baseline: ungrounded caught {baseline_ungrounded_caught}/{ungrounded_total}, "
            f"supported passed {baseline_supported_passed}/{supported_total}"
        )
        print(
            f"Latency: p50={p50}ms, p95={p95}ms | Avg tokens/check={avg_tokens} "
            f"(~${est_usd_per_1k:.4f} / €{est_eur_per_1k:.4f} per 1,000 checks)"
        )
        print(f"Quality Gate (>=23/25 caught & >=20/25 passed): {'PASS' if summary['quality_gate_passed'] else 'FAIL'}")
        return 0 if summary["quality_gate_passed"] else 1
    finally:
        if prodtest_id:
            subprocess.run([os.path.expanduser("~/bin/s1m-prodtest"), "end", prodtest_id], check=False)
        if maint_started:
            subprocess.run([os.path.expanduser("~/bin/s1mobs-maint"), "off"], check=False)


if __name__ == "__main__":
    raise SystemExit(main())
