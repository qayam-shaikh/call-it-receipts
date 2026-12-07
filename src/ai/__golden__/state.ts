import type { MatchState } from "../../engine/types";
import { MATCH_META } from "../matchMeta";

/**
 * The illustrative §7.2 context: innings 2, 14.3, Kohli 40*, Pandya at the
 * other end, Haris Rauf bowling. It is a valid state for the real roster even
 * though the actual match had a different score at this point.
 */
export const GOLDEN_STATE: MatchState = {
  innings: 2,
  over: 14,
  legalBallsInOver: 3,
  score: 128,
  wickets: 3,
  battingTeam: "India",
  bowlingTeam: "Pakistan",
  striker: "V Kohli",
  nonStriker: "HH Pandya",
  bowler: "Haris Rauf",
  target: 160,
  legalBallsLeftInnings: 39,
  batterRuns: { "V Kohli": 40, "HH Pandya": 20 },
  last12: [],
  roster: MATCH_META.rosters,
};

export function goldenState(
  overrides: Partial<MatchState> = {},
): MatchState {
  return { ...GOLDEN_STATE, ...overrides };
}
