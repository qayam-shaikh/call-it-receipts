import type { Claim, MatchState } from "./types";

export interface Suggestion {
  label: string;
  claim: Claim;
}

function noWicketThisOver(state: MatchState): Suggestion {
  return {
    label: "No wicket this over",
    claim: {
      measure: "WICKET",
      filters: {},
      comparator: "==",
      target: 0,
      window: {
        end: {
          type: "OVER_END",
          innings: state.innings,
          over: state.over,
        },
      },
      countFrom: "LOCK",
    },
  };
}

function wicketInNextBalls(state: MatchState, n: number): Suggestion {
  return {
    label: "Wicket in the next 3 balls",
    claim: {
      measure: "WICKET",
      filters: {},
      comparator: ">=",
      target: 1,
      window: { end: { type: "BALLS", n } },
      countFrom: "LOCK",
    },
  };
}

function noBoundaryThisOver(state: MatchState): Suggestion {
  return {
    label: "No boundary this over",
    claim: {
      measure: "BOUNDARY",
      filters: {},
      comparator: "==",
      target: 0,
      window: {
        end: {
          type: "OVER_END",
          innings: state.innings,
          over: state.over,
        },
      },
      countFrom: "LOCK",
    },
  };
}

function sixInNextOver(state: MatchState): Suggestion {
  return {
    label: "Six in the next over",
    claim: {
      measure: "SIX",
      filters: {},
      comparator: ">=",
      target: 1,
      window: {
        end: {
          type: "OVER_END",
          innings: state.innings,
          over: state.over + 1,
        },
        fromOver: state.over + 1,
      },
      countFrom: "LOCK",
    },
  };
}

/**
 * The three deterministic quick-call chips from §11.5.
 *
 * These never call the AI: each chip ships with a prebuilt Claim that is valid
 * at the supplied state. When the match is over there is nothing callable left,
 * so the live screen shows the match-over summary instead of the composer.
 */
export function suggestionsForState(state: MatchState): Suggestion[] {
  if (state.legalBallsLeftInnings <= 0) return [];

  const ballsLeftInOver = Math.max(0, 6 - state.legalBallsInOver);

  const first =
    ballsLeftInOver > 0
      ? noWicketThisOver(state)
      : wicketInNextBalls(state, Math.min(3, state.legalBallsLeftInnings));

  let second: Suggestion;
  if (ballsLeftInOver === 0 && state.over >= 20) {
    // Defensive: no over window is left, but balls remain. This cannot happen
    // with deriveState, yet keeps every generated claim callable.
    second = {
      label: "No boundary in the next 3 balls",
      claim: {
        measure: "BOUNDARY",
        filters: {},
        comparator: "==",
        target: 0,
        window: {
          end: {
            type: "BALLS",
            n: Math.min(3, state.legalBallsLeftInnings),
          },
        },
        countFrom: "LOCK",
      },
    };
  } else if (state.over >= 20 || (ballsLeftInOver > 0 && ballsLeftInOver <= 2)) {
    second = noBoundaryThisOver(state);
  } else {
    second = sixInNextOver(state);
  }

  const strikerRuns = state.batterRuns[state.striker] ?? 0;
  const milestone =
    strikerRuns < 50 && strikerRuns >= 35
      ? 50
      : strikerRuns < 100 && strikerRuns >= 85
        ? 100
        : null;

  let third: Suggestion;
  if (milestone !== null) {
    third = {
      label: `${state.striker} reaches ${milestone}`,
      claim: {
        measure: "RUNS_BAT",
        filters: { batter: state.striker },
        comparator: ">=",
        target: milestone,
        window: {
          end: { type: "BATTER_OUT", batter: state.striker },
        },
        countFrom: "INNINGS_START",
      },
    };
  } else if (state.innings === 2) {
    third = {
      label: `${state.battingTeam} win the match`,
      claim: {
        measure: "MATCH_RESULT",
        filters: {},
        comparator: "==",
        target: state.battingTeam,
        window: { end: { type: "MATCH_END" } },
        countFrom: "LOCK",
      },
    };
  } else {
    const formulaTarget =
      Math.floor((state.score + state.legalBallsLeftInnings * 1.4) / 10) * 10;
    // Keep the chip callable and non-trivial if the formula lands at or below
    // the score already on the board (only possible very late in an innings).
    const target = Math.max(
      formulaTarget,
      (Math.floor(state.score / 10) + 1) * 10,
    );
    third = {
      label: `${state.battingTeam} finish with ${target}+`,
      claim: {
        measure: "RUNS_TOTAL",
        filters: { battingTeam: state.battingTeam },
        comparator: ">=",
        target,
        window: { end: { type: "INNINGS_END" } },
        countFrom: "INNINGS_START",
      },
    };
  }

  return [first, second, third];
}
