import type { Claim } from "../engine/types";

export type ParseRejectReason =
  | "UNVERIFIABLE"
  | "AMBIGUOUS"
  | "PAST_EVENT"
  | "OFF_TOPIC";

export type ParseFailureReason = ParseRejectReason | "INVALID" | "RATE_LIMITED" | "AI_DOWN";

export type ParseResponse =
  | {
      ok: true;
      claim: Claim;
      interpretation: string;
      confidence: number;
      assumptions: string[];
    }
  | {
      ok: false;
      reason: ParseFailureReason;
      message: string;
      suggestions: string[];
    };
