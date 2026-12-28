"""dm-rag-gate: EU-TEE RAG Evidence & Citation Gate powered by Decision Models reax-1.5."""

from .core import (
    ClaimResult,
    GateConfig,
    GateResult,
    RagEvidenceGate,
    check_answer,
    check_deterministic_citations,
    split_sentences,
)
from .integrations import langchain_citation_gate, llamaindex_verify_response

__all__ = [
    "ClaimResult",
    "GateConfig",
    "GateResult",
    "RagEvidenceGate",
    "check_answer",
    "check_deterministic_citations",
    "split_sentences",
    "langchain_citation_gate",
    "llamaindex_verify_response",
]
__version__ = "0.1.0"
