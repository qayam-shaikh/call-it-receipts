import type { Claim, MatchState } from "../engine/types";

const MEASURE_LABEL: Record<Claim["measure"], string> = {
  WICKET: "wicket",
  BOUNDARY: "boundary",
  FOUR: "four",
  SIX: "six",
  DOT: "dot ball",
  WIDE: "wide",
  NO_BALL: "no-ball",
  RUNS_BAT: "runs",
  RUNS_TOTAL: "runs",
  MATCH_RESULT: "match result",
};

function plural(value: string, count: number): string {
  return count === 1 ? value : `${value}s`;
}

/** Compact, readable claim facts for the ConfirmSheet detail chips. */
export function claimDetails(claim: Claim): Array<{ label: string; value: string }> {
  const target = claim.target;
  const measure = MEASURE_LABEL[claim.measure];
  const what =
    typeof target === "number" && claim.comparator === "==" && target === 0
      ? `No ${plural(measure, 2)}`
      : `${measure} ${claim.comparator} ${target}`;
  const end = claim.window.end;
  const until =
    end.type === "OVER_END"
      ? `Through over ${end.over}`
      : end.type === "BALLS"
        ? `Next ${end.n} ${plural("ball", end.n)}`
        : end.type === "INNINGS_END"
          ? "This innings"
          : end.type === "BATTER_OUT"
            ? `Until ${end.batter} is out`
            : "Match end";
  const people = [
    claim.filters.batter,
    claim.filters.dismissedBatter,
    claim.filters.bowler,
    claim.filters.battingTeam,
    end.type === "BATTER_OUT" ? end.batter : undefined,
    claim.measure === "MATCH_RESULT" && typeof claim.target === "string"
      ? claim.target
      : undefined,
  ].filter((value): value is string => Boolean(value));

  return [
    { label: "What", value: what },
    { label: "Until", value: until },
    ...(people.length > 0
      ? [{ label: "Who", value: [...new Set(people)].join(" · ") }]
      : []),
  ];
}

/**
 * Move an OVER_END window one over without allowing a past or reversed window.
 * Returns null when no safe adjustment exists.
 */
export function tweakEndOver(
  claim: Claim,
  state: MatchState,
  delta: -1 | 1,
): Claim | null {
  const end = claim.window.end;
  if (end.type !== "OVER_END") return null;

  const firstOpenOver =
    state.legalBallsInOver >= 6 ? state.over + 1 : state.over;
  const minimum = Math.max(firstOpenOver, claim.window.fromOver ?? firstOpenOver);
  const over = end.over + delta;
  if (over < minimum || over > 20) return null;

  return {
    ...claim,
    window: {
      ...claim.window,
      end: { ...end, over },
    },
  };
}

const ADJUSTED = / \(adjusted: through over \d+\)$/;

/**
 * Interpretation text after a window tweak. The receipt prints this text, so it
 * must name the over the claim now ends on. Re-tweaking replaces the old note.
 */
export function adjustedInterpretation(interpretation: string, over: number): string {
  return `${interpretation.replace(ADJUSTED, "")} (adjusted: through over ${over})`;
}
