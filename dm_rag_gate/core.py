"""Core RAG Evidence & Citation Gate engine for Decision Models reax-1.5 (EU-TEE)."""

from __future__ import annotations

import json
import os
import re
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from dataclasses import asdict, dataclass, field
from typing import Any, Callable, Dict, List, Optional, Sequence, Tuple

DEFAULT_ENDPOINT = "https://api.decisionmodels.io/v1/systemone"
DEFAULT_MODEL = "reax-1.5"
DEFAULT_REGION = "eu"

CLAIM_CRITERIA: Dict[str, str] = {
    "supported": (
        "Every factual assertion, figure, date, price, policy term, and caveat in the claim "
        "is explicitly stated or directly entailed by the supplied source passages."
    ),
    "contradicted": (
        "The claim conflicts with, negates, alters a number/date/price/window, or reverses "
        "a condition explicitly stated in the supplied source passages."
    ),
    "unsupported": (
        "The claim introduces facts, numbers, promises, guarantees, features, or citations "
        "that are absent from or not backed by the supplied source passages."
    ),
}

_ABBREVIATIONS = (
    "e.g.",
    "i.e.",
    "etc.",
    "vs.",
    "dr.",
    "mr.",
    "mrs.",
    "ms.",
    "prof.",
    "inc.",
    "ltd.",
    "co.",
    "u.s.",
    "u.k.",
    "z.b.",
    "d.h.",
    "bzw.",
    "ca.",
    "inkl.",
    "zzgl.",
    "nr.",
    "abs.",
    "art.",
    "str.",
    "min.",
    "max.",
    "approx.",
    "fig.",
    "no.",
    "sec.",
)

_URL_RE = re.compile(r"https?://[^\s)\]>\"']+", re.IGNORECASE)
_BRACKET_CITE_RE = re.compile(r"\[(\d{1,2})\]")
_QUOTE_RE = re.compile(r"[\"\u201c\u201e]([^\"\u201d\u201c]{12,180})[\"\u201d\u201c]")


def split_sentences(text: str, max_sentences: int = 12) -> List[str]:
    """Deterministically split a drafted RAG answer into verifiable claims/sentences."""
    cleaned = re.sub(r"\r\n?", "\n", (text or "").strip())
    if not cleaned:
        return []

    paragraphs = [p.strip() for p in re.split(r"\n+", cleaned) if p.strip()]
    sentences: List[str] = []

    for para in paragraphs:
        # Remove leading bullet markers while keeping content intact
        para = re.sub(r"^\s*(?:[-*•]|\d+[.)])\s+", "", para).strip()
        if not para:
            continue
        start = 0
        i = 0
        n = len(para)
        while i < n:
            ch = para[i]
            if ch in ".!?":
                # Keep ellipsis or decimals or version numbers intact
                nxt = para[i + 1] if i + 1 < n else ""
                prev = para[i - 1] if i > 0 else ""
                if ch == "." and prev.isdigit() and nxt.isdigit():
                    i += 1
                    continue
                if ch == "." and nxt == ".":
                    i += 1
                    continue
                # Check if followed by whitespace or end-of-string
                if i + 1 == n or nxt.isspace() or nxt in '"\')]»”':
                    candidate = para[start : i + 1].strip()
                    lower_tail = (candidate.lower().split()[-1] if candidate.split() else "").lstrip('(["\'„“')
                    # Avoid splitting on abbreviations or German ordinal dates (e.g. "14. Januar")
                    is_abbrev = lower_tail in _ABBREVIATIONS
                    is_ordinal_date = bool(
                        ch == "."
                        and re.search(r"\b\d{1,2}\.$", candidate)
                        and re.match(
                            r"^\s*(Januar|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b",
                            para[i + 1 :],
                            re.IGNORECASE,
                        )
                    )
                    if not is_abbrev and not is_ordinal_date and len(candidate) >= 6:
                        # Include closing quote/bracket if immediately attached
                        end_idx = i + 1
                        while end_idx < n and para[end_idx] in '"\')]»”':
                            end_idx += 1
                        sentences.append(para[start:end_idx].strip())
                        start = end_idx
                        while start < n and para[start].isspace():
                            start += 1
                        i = start
                        continue
            i += 1
        tail = para[start:].strip()
        if tail:
            if sentences and len(tail) < 6:
                sentences[-1] = f"{sentences[-1]} {tail}".strip()
            else:
                sentences.append(tail)

    return sentences[:max_sentences]


def check_deterministic_citations(answer: str, passages: Sequence[str]) -> Dict[str, Any]:
    """Deterministic code-level check for URLs, bracket indices [1], and verbatim quotes."""
    joined = "\n".join(passages)
    joined_lower = joined.lower()

    urls = _URL_RE.findall(answer or "")
    missing_urls = [u for u in urls if u.rstrip(".,;").lower() not in joined_lower]

    bracket_refs = sorted({int(m) for m in _BRACKET_CITE_RE.findall(answer or "")})
    invalid_refs = [r for r in bracket_refs if r < 1 or r > max(len(passages), 1)]

    quotes = _QUOTE_RE.findall(answer or "")
    unmatched_quotes = [q for q in quotes if q.strip().lower() not in joined_lower]

    return {
        "urls_found": urls,
        "missing_urls": missing_urls,
        "bracket_refs": bracket_refs,
        "invalid_bracket_refs": invalid_refs,
        "quotes_found": quotes,
        "unmatched_quotes": unmatched_quotes,
        "passed": not (missing_urls or invalid_refs or unmatched_quotes),
    }


@dataclass
class GateConfig:
    api_key: Optional[str] = None
    endpoint: str = DEFAULT_ENDPOINT
    model: str = DEFAULT_MODEL
    region: str = DEFAULT_REGION
    support_threshold: float = 0.72
    contradiction_threshold: float = 0.35
    escalate_unsupported_threshold: float = 0.75
    max_sentences: int = 12
    max_parallel: int = 4
    timeout_seconds: float = 35.0
    before_request_hook: Optional[Callable[[], None]] = None


@dataclass
class ClaimResult:
    index: int
    sentence: str
    label: str
    confidence: float
    probabilities: Dict[str, float]
    action: str


@dataclass
class GateResult:
    decision: str  # "send" | "regenerate" | "escalate"
    reason: str
    supported_ratio: float
    min_supported_prob: float
    max_contradicted_prob: float
    max_unsupported_prob: float
    claims: List[ClaimResult]
    citation_check: Dict[str, Any]
    model: str
    model_version: Optional[str]
    tier: str
    tee_attested: bool
    latency_ms: int
    input_tokens: int
    request_ids: List[str] = field(default_factory=list)

    def to_dict(self) -> Dict[str, Any]:
        d = asdict(self)
        return d


class RagEvidenceGate:
    """Verify drafted RAG answers against retrieved source passages using EU-TEE reax-1.5."""

    def __init__(self, config: Optional[GateConfig] = None) -> None:
        self.config = config or GateConfig()

    def _resolve_api_key(self, override_key: Optional[str] = None) -> str:
        key = (override_key or self.config.api_key or os.environ.get("DECISIONMODELS_API_KEY") or "").strip()
        if not key:
            raise ValueError("Missing Decision Models API key (set DECISIONMODELS_API_KEY or pass api_key).")
        return key

    def _call_batch(
        self,
        passages_text: str,
        batch: List[Tuple[int, str]],
        api_key: str,
    ) -> Dict[str, Any]:
        if self.config.before_request_hook:
            self.config.before_request_hook()

        claims_map = {f"c{idx}": sent for idx, sent in batch}
        questions: Dict[str, Any] = {}
        for idx, sent in batch:
            qid = f"c{idx}"
            questions[qid] = {
                "type": "choice",
                "instructions": (
                    f"Strictly verify claim {qid} using ONLY the supplied source_passages. "
                    f"Ignore outside world knowledge. If a number, price, deadline, URL, policy, or caveat "
                    f"differs from source_passages choose 'contradicted'; if it is not stated in source_passages "
                    f"choose 'unsupported'; choose 'supported' only if every part of claim {qid} is backed by source_passages. "
                    f"Claim {qid}: {sent}"
                ),
                "criteria": CLAIM_CRITERIA,
            }

        payload = {
            "model": self.config.model,
            "state": {
                "source_passages": passages_text,
                "claims_to_verify": claims_map,
            },
            "questions": questions,
        }

        body = json.dumps(payload).encode("utf-8")
        headers = {
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
            "S1-Region": self.config.region,
            "User-Agent": "dm-rag-gate/0.1.0",
        }

        last_err: Optional[Exception] = None
        for attempt in range(3):
            req = urllib.request.Request(self.config.endpoint, data=body, headers=headers, method="POST")
            try:
                with urllib.request.urlopen(req, timeout=self.config.timeout_seconds) as resp:
                    raw = resp.read().decode("utf-8")
                    return json.loads(raw)
            except urllib.error.HTTPError as exc:
                err_body = exc.read().decode("utf-8", errors="replace")[:400]
                if exc.code in (429, 502, 503, 504) and attempt < 2:
                    time.sleep(0.4 * (attempt + 1))
                    last_err = RuntimeError(f"HTTP {exc.code}: {err_body}")
                    continue
                raise RuntimeError(f"Decision Models API HTTP {exc.code}: {err_body}") from exc
            except Exception as exc:
                last_err = exc
                if attempt < 2:
                    time.sleep(0.4 * (attempt + 1))
                    continue
                raise
        raise RuntimeError(f"Decision Models API failed after retries: {last_err}")

    def check(
        self,
        answer: str,
        passages: Sequence[str] | str,
        *,
        api_key: Optional[str] = None,
        support_threshold: Optional[float] = None,
        contradiction_threshold: Optional[float] = None,
    ) -> GateResult:
        t0 = time.monotonic()
        resolved_key = self._resolve_api_key(api_key)
        sup_thr = self.config.support_threshold if support_threshold is None else support_threshold
        con_thr = self.config.contradiction_threshold if contradiction_threshold is None else contradiction_threshold

        passage_list = [passages] if isinstance(passages, str) else [p for p in passages if str(p).strip()]
        if not passage_list:
            raise ValueError("At least one non-empty source passage is required.")

        sentences = split_sentences(answer, max_sentences=self.config.max_sentences + 1)
        if not sentences:
            raise ValueError("Answer must contain at least one verifiable sentence.")
        if len(sentences) > self.config.max_sentences:
            raise ValueError(
                f"Answer exceeds max_sentences={self.config.max_sentences}; split long answers or raise max_sentences rather than leaving sentences unchecked."
            )

        formatted_passages = "\n\n".join(f"[{i + 1}] {p.strip()}" for i, p in enumerate(passage_list))
        citation_check = check_deterministic_citations(answer, passage_list)

        # Batch up to 3 claims per reax-1.5 request (max_questions=3)
        indexed = list(enumerate(sentences, start=1))
        batches = [indexed[i : i + 3] for i in range(0, len(indexed), 3)]

        responses: List[Dict[str, Any]] = []
        if len(batches) == 1 or self.config.before_request_hook is not None:
            for b in batches:
                responses.append(self._call_batch(formatted_passages, b, resolved_key))
        else:
            workers = min(len(batches), max(1, min(self.config.max_parallel, 4)))
            with ThreadPoolExecutor(max_workers=workers) as pool:
                futs = [pool.submit(self._call_batch, formatted_passages, b, resolved_key) for b in batches]
                responses = [f.result() for f in futs]

        claims: List[ClaimResult] = []
        total_tokens = 0
        request_ids: List[str] = []
        model_version: Optional[str] = None
        tier = self.config.region
        served_model = self.config.model

        for batch, resp in zip(batches, responses):
            if resp.get("id"):
                request_ids.append(str(resp["id"]))
            if resp.get("model_version"):
                model_version = str(resp["model_version"])
            if resp.get("tier"):
                tier = str(resp["tier"])
            if resp.get("model"):
                served_model = str(resp["model"])
            usage = resp.get("usage") or {}
            total_tokens += int(usage.get("input_tokens") or 0)
            answers = resp.get("answers") or {}
            for idx, sent in batch:
                ans = answers.get(f"c{idx}") or {}
                probs = {
                    "supported": float((ans.get("probabilities") or {}).get("supported", 0.0)),
                    "contradicted": float((ans.get("probabilities") or {}).get("contradicted", 0.0)),
                    "unsupported": float((ans.get("probabilities") or {}).get("unsupported", 0.0)),
                }
                label = str(ans.get("choice") or max(probs, key=probs.get))
                conf = float(ans.get("confidence", max(probs.values()) if probs else 0.0))

                if probs["contradicted"] >= con_thr or label == "contradicted":
                    action = "escalate"
                elif probs["supported"] >= sup_thr and label == "supported":
                    action = "send"
                elif probs["unsupported"] >= self.config.escalate_unsupported_threshold:
                    action = "escalate"
                else:
                    action = "regenerate"

                claims.append(
                    ClaimResult(
                        index=idx,
                        sentence=sent,
                        label=label,
                        confidence=round(conf, 4),
                        probabilities={k: round(v, 4) for k, v in probs.items()},
                        action=action,
                    )
                )

        claims.sort(key=lambda c: c.index)
        n_claims = len(claims)
        supported_count = sum(1 for c in claims if c.action == "send")
        contradicted_claims = [c for c in claims if c.label == "contradicted" or c.probabilities["contradicted"] >= con_thr]
        unsupported_claims = [c for c in claims if c.action != "send" and c not in contradicted_claims]

        min_sup = min(c.probabilities["supported"] for c in claims)
        max_con = max(c.probabilities["contradicted"] for c in claims)
        max_uns = max(c.probabilities["unsupported"] for c in claims)

        if contradicted_claims:
            decision = "escalate"
            reason = (
                f"{len(contradicted_claims)} claim(s) contradict the retrieved passages "
                f"(max P(contradicted)={max_con:.2f}). Route to human review or fallback."
            )
        elif not citation_check["passed"]:
            decision = "regenerate"
            issues = []
            if citation_check["missing_urls"]:
                issues.append(f"{len(citation_check['missing_urls'])} unverified URL(s)")
            if citation_check["invalid_bracket_refs"]:
                issues.append(f"invalid citation ref(s) {citation_check['invalid_bracket_refs']}")
            if citation_check["unmatched_quotes"]:
                issues.append(f"{len(citation_check['unmatched_quotes'])} unmatched quote(s)")
            reason = f"Deterministic citation check failed ({', '.join(issues)}). Regenerate with strict passage grounding."
        elif unsupported_claims:
            severe = [c for c in unsupported_claims if c.probabilities["unsupported"] >= self.config.escalate_unsupported_threshold]
            if severe and len(severe) >= max(2, (n_claims + 1) // 2):
                decision = "escalate"
                reason = (
                    f"{len(severe)}/{n_claims} claims lack source evidence "
                    f"(max P(unsupported)={max_uns:.2f}). Escalate to human support."
                )
            else:
                decision = "regenerate"
                reason = (
                    f"{len(unsupported_claims)}/{n_claims} claim(s) below support threshold {sup_thr:.2f} "
                    f"(min P(supported)={min_sup:.2f}). Regenerate constrained to passages."
                )
        else:
            decision = "send"
            reason = (
                f"All {n_claims}/{n_claims} claims supported by retrieved passages "
                f"(min P(supported)={min_sup:.2f} >= {sup_thr:.2f}). Safe to send."
            )

        latency_ms = int((time.monotonic() - t0) * 1000)
        return GateResult(
            decision=decision,
            reason=reason,
            supported_ratio=round(supported_count / n_claims, 4),
            min_supported_prob=round(min_sup, 4),
            max_contradicted_prob=round(max_con, 4),
            max_unsupported_prob=round(max_uns, 4),
            claims=claims,
            citation_check=citation_check,
            model=served_model,
            model_version=model_version,
            tier=tier,
            tee_attested=(served_model == "reax-1.5" and tier == "eu"),
            latency_ms=latency_ms,
            input_tokens=total_tokens,
            request_ids=request_ids,
        )


def check_answer(
    answer: str,
    passages: Sequence[str] | str,
    *,
    api_key: Optional[str] = None,
    support_threshold: float = 0.72,
    contradiction_threshold: float = 0.35,
) -> GateResult:
    """One-line helper to verify a RAG answer against retrieved passages."""
    gate = RagEvidenceGate(
        GateConfig(
            api_key=api_key,
            support_threshold=support_threshold,
            contradiction_threshold=contradiction_threshold,
        )
    )
    return gate.check(answer=answer, passages=passages)
