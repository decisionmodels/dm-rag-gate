export interface ClaimProbabilities {
  supported: number;
  contradicted: number;
  unsupported: number;
}

export interface ClaimResult {
  index: number;
  sentence: string;
  label: "supported" | "contradicted" | "unsupported" | string;
  confidence: number;
  probabilities: ClaimProbabilities;
  action: "send" | "regenerate" | "escalate";
}

export interface CitationCheckResult {
  urls_found: string[];
  missing_urls: string[];
  bracket_refs: number[];
  invalid_bracket_refs: number[];
  quotes_found: string[];
  unmatched_quotes: string[];
  passed: boolean;
}

export interface GateResult {
  decision: "send" | "regenerate" | "escalate";
  reason: string;
  supported_ratio: number;
  min_supported_prob: number;
  max_contradicted_prob: number;
  max_unsupported_prob: number;
  claims: ClaimResult[];
  citation_check: CitationCheckResult;
  model: string;
  model_version: string | null;
  tier: string;
  tee_attested: boolean;
  latency_ms: number;
  input_tokens: number;
  request_ids: string[];
}

export interface CheckRagEvidenceOptions {
  answer: string;
  passages: string | string[];
  apiKey?: string;
  endpoint?: string;
  model?: string;
  region?: string;
  supportThreshold?: number;
  contradictionThreshold?: number;
  escalateUnsupportedThreshold?: number;
  maxSentences?: number;
  timeoutMs?: number;
}

export declare function splitSentences(text: string, maxSentences?: number): string[];
export declare function checkDeterministicCitations(answer: string, passages: string | string[]): CitationCheckResult;
export declare function checkRagEvidence(options: CheckRagEvidenceOptions): Promise<GateResult>;
