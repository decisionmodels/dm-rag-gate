"""Drop-in LangChain and LlamaIndex wrappers for dm-rag-gate."""

from __future__ import annotations

from typing import Any, Callable, Dict, Optional, Sequence

from .core import GateConfig, GateResult, RagEvidenceGate


def langchain_citation_gate(
    *,
    api_key: Optional[str] = None,
    support_threshold: float = 0.72,
    contradiction_threshold: float = 0.35,
    on_escalate: Optional[Callable[[Dict[str, Any], GateResult], Any]] = None,
    on_regenerate: Optional[Callable[[Dict[str, Any], GateResult], Any]] = None,
) -> Callable[[Dict[str, Any]], Dict[str, Any]]:
    """Return a callable compatible with LangChain LCEL RunnableLambda.

    Expects input dict with ``answer`` (str) and ``context`` or ``passages``
    (list of strings or LangChain Document objects with ``.page_content``).
    """
    gate = RagEvidenceGate(
        GateConfig(
            api_key=api_key,
            support_threshold=support_threshold,
            contradiction_threshold=contradiction_threshold,
        )
    )

    def _run(payload: Dict[str, Any]) -> Dict[str, Any]:
        answer = str(payload.get("answer") or payload.get("output") or "")
        raw_docs = payload.get("passages") or payload.get("context") or []
        passages = [
            getattr(doc, "page_content", str(doc))
            for doc in (raw_docs if isinstance(raw_docs, (list, tuple)) else [raw_docs])
        ]
        result = gate.check(answer=answer, passages=passages)
        out = {**payload, "gate": result.to_dict(), "decision": result.decision}
        if result.decision == "escalate" and on_escalate is not None:
            out["handled"] = on_escalate(payload, result)
        elif result.decision == "regenerate" and on_regenerate is not None:
            out["handled"] = on_regenerate(payload, result)
        return out

    return _run


def llamaindex_verify_response(
    response: Any,
    *,
    api_key: Optional[str] = None,
    support_threshold: float = 0.72,
    contradiction_threshold: float = 0.35,
) -> GateResult:
    """Verify a LlamaIndex Response object using its ``source_nodes``."""
    answer = str(getattr(response, "response", response))
    source_nodes: Sequence[Any] = getattr(response, "source_nodes", []) or []
    passages = [
        node.get_content() if hasattr(node, "get_content") else str(getattr(node, "text", node))
        for node in source_nodes
    ]
    gate = RagEvidenceGate(
        GateConfig(
            api_key=api_key,
            support_threshold=support_threshold,
            contradiction_threshold=contradiction_threshold,
        )
    )
    return gate.check(answer=answer, passages=passages)
