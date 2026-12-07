import { describe, expect, it } from "vitest";
import {
  claimSchema,
  claimSchemaForContext,
  validateClaim,
} from "../schema";
import type { Claim } from "../types";
import { META, makeClaim, makeState } from "./fixtures";

const state = makeState();

function check(claim: unknown) {
  return validateClaim(claim, state, META);
}

describe("claim schema (§7.1)", () => {
  it("accepts a valid over-end claim and defaults filters to {}", () => {
    const result = claimSchema.safeParse({
      measure: "BOUNDARY",
      comparator: "==",
      target: 0,
      window: { end: { type: "OVER_END", innings: 2, over: 15 } },
      countFrom: "LOCK",
    });

    expect(result.success).toBe(true);
    if (result.success) expect(result.data.filters).toEqual({});
  });

  it("accepts the documented mapping examples that fit the context", () => {
    const examples: Claim[] = [
      makeClaim({
        measure: "BOUNDARY",
        comparator: "==",
        target: 0,
        window: { end: { type: "OVER_END", innings: 2, over: 16 } },
      }),
      makeClaim({
        measure: "SIX",
        comparator: ">=",
        target: 2,
        window: {
          end: { type: "OVER_END", innings: 2, over: 16 },
          fromOver: 15,
        },
      }),
      makeClaim({
        measure: "RUNS_BAT",
        filters: { batter: "V Kohli" },
        comparator: ">=",
        target: 50,
        window: { end: { type: "BATTER_OUT", batter: "V Kohli" } },
        countFrom: "INNINGS_START",
      }),
      makeClaim({
        measure: "RUNS_TOTAL",
        filters: { battingTeam: "India" },
        comparator: ">=",
        target: 160,
        window: { end: { type: "INNINGS_END" } },
        countFrom: "INNINGS_START",
      }),
      makeClaim({
        measure: "MATCH_RESULT",
        comparator: "==",
        target: "India",
        window: { end: { type: "MATCH_END" } },
      }),
    ];

    for (const example of examples) {
      expect(check(example)).toEqual({ ok: true, claim: example });
    }
  });

  it("rejects players and teams outside the roster", () => {
    const unknownBatter = check(
      makeClaim({
        measure: "BOUNDARY",
        filters: { batter: "Virat Kohli" },
        comparator: ">=",
        target: 1,
        window: { end: { type: "BALLS", n: 6 } },
      }),
    );
    expect(unknownBatter.ok).toBe(false);
    if (!unknownBatter.ok) expect(unknownBatter.error).toContain("roster");

    const unknownTeam = check(
      makeClaim({
        measure: "RUNS_TOTAL",
        filters: { battingTeam: "Australia" },
        comparator: ">=",
        target: 10,
        window: { end: { type: "INNINGS_END" } },
      }),
    );
    expect(unknownTeam.ok).toBe(false);

    const unknownBowler = check(
      makeClaim({
        measure: "WICKET",
        filters: { bowler: "Jasprit Bumrah" },
        comparator: ">=",
        target: 1,
        window: { end: { type: "BALLS", n: 6 } },
      }),
    );
    expect(unknownBowler.ok).toBe(false);

    const unknownWindowBatter = check(
      makeClaim({
        measure: "RUNS_BAT",
        filters: { batter: "V Kohli" },
        comparator: ">=",
        target: 50,
        window: { end: { type: "BATTER_OUT", batter: "MS Dhoni" } },
        countFrom: "INNINGS_START",
      }),
    );
    expect(unknownWindowBatter.ok).toBe(false);
  });

  it("enforces the RUNS_BAT and INNINGS_START rules", () => {
    const missingBatter = check(
      makeClaim({
        measure: "RUNS_BAT",
        comparator: ">=",
        target: 50,
        window: { end: { type: "BATTER_OUT", batter: "V Kohli" } },
        countFrom: "INNINGS_START",
      }),
    );
    expect(missingBatter).toEqual({
      ok: false,
      error: "A batter-runs call needs filters.batter.",
    });

    const wrongMeasure = check(
      makeClaim({
        measure: "WICKET",
        comparator: ">=",
        target: 1,
        window: { end: { type: "BALLS", n: 6 } },
        countFrom: "INNINGS_START",
      }),
    );
    expect(wrongMeasure.ok).toBe(false);
    if (!wrongMeasure.ok) {
      expect(wrongMeasure.error).toContain("INNINGS_START");
    }
  });

  it("enforces MATCH_RESULT shape", () => {
    const valid = check(
      makeClaim({
        measure: "MATCH_RESULT",
        comparator: "==",
        target: "Pakistan",
        window: { end: { type: "MATCH_END" } },
      }),
    );
    expect(valid.ok).toBe(true);

    const wrongComparator = check(
      makeClaim({
        measure: "MATCH_RESULT",
        comparator: ">=",
        target: "Pakistan",
        window: { end: { type: "MATCH_END" } },
      }),
    );
    expect(wrongComparator.ok).toBe(false);

    const numericTarget = check(
      makeClaim({
        measure: "MATCH_RESULT",
        comparator: "==",
        target: 1,
        window: { end: { type: "MATCH_END" } },
      }),
    );
    expect(numericTarget.ok).toBe(false);

    const wrongWindow = check(
      makeClaim({
        measure: "MATCH_RESULT",
        comparator: "==",
        target: "Pakistan",
        window: { end: { type: "INNINGS_END" } },
      }),
    );
    expect(wrongWindow.ok).toBe(false);

    const unknownTeam = check(
      makeClaim({
        measure: "MATCH_RESULT",
        comparator: "==",
        target: "Australia",
        window: { end: { type: "MATCH_END" } },
      }),
    );
    expect(unknownTeam.ok).toBe(false);
  });

  it("rejects malformed targets and windows", () => {
    const negative = check(
      makeClaim({
        measure: "WICKET",
        comparator: ">=",
        target: -1,
        window: { end: { type: "BALLS", n: 6 } },
      }),
    );
    expect(negative.ok).toBe(false);

    const float = check(
      makeClaim({
        measure: "WICKET",
        comparator: ">=",
        target: 1.5,
        window: { end: { type: "BALLS", n: 6 } },
      }),
    );
    expect(float.ok).toBe(false);

    const meaninglessZero = check(
      makeClaim({
        measure: "WICKET",
        comparator: ">=",
        target: 0,
        window: { end: { type: "BALLS", n: 6 } },
      }),
    );
    expect(meaninglessZero.ok).toBe(false);

    const zeroBalls = check(
      makeClaim({
        measure: "WICKET",
        comparator: ">=",
        target: 1,
        window: { end: { type: "BALLS", n: 0 } },
      }),
    );
    expect(zeroBalls.ok).toBe(false);

    const tooManyBalls = check(
      makeClaim({
        measure: "WICKET",
        comparator: ">=",
        target: 1,
        window: { end: { type: "BALLS", n: 61 } },
      }),
    );
    expect(tooManyBalls.ok).toBe(false);
  });

  it("rejects windows that are already over or in another innings", () => {
    const otherInnings = check(
      makeClaim({
        measure: "BOUNDARY",
        comparator: "==",
        target: 0,
        window: { end: { type: "OVER_END", innings: 1, over: 15 } },
      }),
    );
    expect(otherInnings.ok).toBe(false);

    const pastOver = check(
      makeClaim({
        measure: "BOUNDARY",
        comparator: "==",
        target: 0,
        window: { end: { type: "OVER_END", innings: 2, over: 13 } },
      }),
    );
    expect(pastOver.ok).toBe(false);

    const finishedOver = check(
      makeClaim({
        measure: "BOUNDARY",
        comparator: "==",
        target: 0,
        window: { end: { type: "OVER_END", innings: 2, over: 14 } },
      }),
    );
    expect(finishedOver.ok).toBe(true);

    const finishedState = makeState({ legalBallsInOver: 6 });
    const noBallsLeft = validateClaim(
      makeClaim({
        measure: "BOUNDARY",
        comparator: "==",
        target: 0,
        window: { end: { type: "OVER_END", innings: 2, over: 14 } },
      }),
      finishedState,
      META,
    );
    expect(noBallsLeft.ok).toBe(false);
    if (!noBallsLeft.ok) {
      expect(noBallsLeft.error).toContain("No legal balls");
    }
  });

  it("rejects an early fromOver and one after the window ends", () => {
    const early = check(
      makeClaim({
        measure: "SIX",
        comparator: ">=",
        target: 1,
        window: {
          end: { type: "OVER_END", innings: 2, over: 16 },
          fromOver: 13,
        },
      }),
    );
    expect(early.ok).toBe(false);

    const afterEnd = check(
      makeClaim({
        measure: "SIX",
        comparator: ">=",
        target: 1,
        window: {
          end: { type: "OVER_END", innings: 2, over: 15 },
          fromOver: 16,
        },
      }),
    );
    expect(afterEnd.ok).toBe(false);
  });

  it("rejects everything once the match is over", () => {
    const finished = makeState({ legalBallsLeftInnings: 0 });
    const result = validateClaim(
      makeClaim({
        measure: "BOUNDARY",
        comparator: "==",
        target: 0,
        window: { end: { type: "BALLS", n: 1 } },
      }),
      finished,
      META,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("match is over");
  });

  it("exposes the same rules as a contextual zod schema for the API route", () => {
    const schema = claimSchemaForContext(state, META);
    const valid = schema.safeParse(
      makeClaim({
        measure: "SIX",
        comparator: ">=",
        target: 1,
        window: { end: { type: "BALLS", n: 1 } },
      }),
    );
    expect(valid.success).toBe(true);

    const invalid = schema.safeParse(
      makeClaim({
        measure: "WICKET",
        comparator: ">=",
        target: 1,
        filters: { bowler: "Nobody" },
        window: { end: { type: "BALLS", n: 1 } },
      }),
    );
    expect(invalid.success).toBe(false);
  });
});

describe("claim sides and degenerate comparators (T6)", () => {
  // Default state: India batting, Pakistan bowling (innings 2).
  const rejectedWith = (claim: Claim, s = state) => {
    const result = validateClaim(claim, s, META);
    expect(result.ok).toBe(false);
    return result.ok ? "" : result.error;
  };

  it("requires the bowler to be on the bowling side", () => {
    const base = makeClaim({
      measure: "WICKET",
      comparator: ">=",
      target: 1,
      window: { end: { type: "BALLS", n: 6 } },
    });
    expect(check({ ...base, filters: { bowler: "Haris Rauf" } }).ok).toBe(true);
    const error = rejectedWith({ ...base, filters: { bowler: "KL Rahul" } });
    expect(error).toContain("not bowling");
    expect(error).toContain("Pakistan");
  });

  it("requires batter, dismissedBatter and the BATTER_OUT batter to be on the batting side", () => {
    const six = makeClaim({
      measure: "SIX",
      comparator: ">=",
      target: 1,
      window: { end: { type: "BALLS", n: 6 } },
    });
    expect(check({ ...six, filters: { batter: "V Kohli" } }).ok).toBe(true);
    expect(rejectedWith({ ...six, filters: { batter: "Babar Azam" } })).toContain(
      "not batting",
    );

    const wicket = makeClaim({
      measure: "WICKET",
      comparator: ">=",
      target: 1,
      window: { end: { type: "BALLS", n: 6 } },
    });
    expect(
      check({ ...wicket, filters: { dismissedBatter: "HH Pandya" } }).ok,
    ).toBe(true);
    expect(
      rejectedWith({ ...wicket, filters: { dismissedBatter: "Babar Azam" } }),
    ).toContain("not batting");

    const runs = makeClaim({
      measure: "RUNS_BAT",
      filters: { batter: "V Kohli" },
      comparator: ">=",
      target: 50,
      window: { end: { type: "BATTER_OUT", batter: "Babar Azam" } },
      countFrom: "INNINGS_START",
    });
    expect(rejectedWith(runs)).toContain("Window batter");
  });

  it("requires filters.battingTeam to be the team batting now", () => {
    const total = (team: string) =>
      makeClaim({
        measure: "RUNS_TOTAL",
        filters: { battingTeam: team },
        comparator: ">=",
        target: 160,
        window: { end: { type: "INNINGS_END" } },
        countFrom: "INNINGS_START",
      });
    expect(check(total("India")).ok).toBe(true);
    expect(rejectedWith(total("Pakistan"))).toContain("not batting");

    // Same rule for a non-runs measure, not only RUNS_TOTAL.
    expect(
      rejectedWith(
        makeClaim({
          measure: "BOUNDARY",
          filters: { battingTeam: "Pakistan" },
          comparator: ">=",
          target: 1,
          window: { end: { type: "BALLS", n: 6 } },
        }),
      ),
    ).toContain("not batting");
  });

  it("does not apply side rules to MATCH_RESULT", () => {
    const result = check(
      makeClaim({
        measure: "MATCH_RESULT",
        filters: { battingTeam: "Pakistan" },
        comparator: "==",
        target: "Pakistan",
        window: { end: { type: "MATCH_END" } },
      }),
    );
    expect(result.ok).toBe(true);
  });

  it("lets an innings-1 MATCH_END call name the side that bats or bowls later", () => {
    // Pakistan batting, India bowling. India bat in innings 2, inside MATCH_END.
    const firstInnings = makeState({
      innings: 1,
      over: 5,
      legalBallsInOver: 2,
      score: 40,
      wickets: 1,
      battingTeam: "Pakistan",
      bowlingTeam: "India",
      striker: "Babar Azam",
      nonStriker: "Mohammad Rizwan",
      bowler: "B Kumar",
      target: undefined,
      legalBallsLeftInnings: 94,
      batterRuns: { "Babar Azam": 12, "Mohammad Rizwan": 20 },
    });
    const kohliSixes = (end: Claim["window"]["end"]) =>
      makeClaim({
        measure: "SIX",
        filters: { batter: "V Kohli", battingTeam: "India" },
        comparator: ">=",
        target: 1,
        window: { end },
      });

    expect(
      validateClaim(kohliSixes({ type: "MATCH_END" }), firstInnings, META).ok,
    ).toBe(true);
    // Any window that dies with innings 1 still has to name the side batting now.
    expect(rejectedWith(kohliSixes({ type: "INNINGS_END" }), firstInnings)).toContain(
      "not batting",
    );
    expect(
      rejectedWith(kohliSixes({ type: "BALLS", n: 6 }), firstInnings),
    ).toContain("not batting");
    // Unknown players are still rejected inside the exception.
    expect(
      rejectedWith(
        makeClaim({
          measure: "SIX",
          filters: { batter: "MS Dhoni" },
          comparator: ">=",
          target: 1,
          window: { end: { type: "MATCH_END" } },
        }),
        firstInnings,
      ),
    ).toContain("roster");
  });

  it("does not extend the MATCH_END exception to innings 2", () => {
    // Only innings 2 remains in the window, so Pakistan can no longer bat.
    expect(
      rejectedWith(
        makeClaim({
          measure: "RUNS_TOTAL",
          filters: { battingTeam: "Pakistan" },
          comparator: ">=",
          target: 10,
          window: { end: { type: "MATCH_END" } },
        }),
      ),
    ).toContain("not batting");
  });

  it("rejects a < 0 call but keeps == 0, <= 0 and < 1", () => {
    const make = (comparator: Claim["comparator"], target: number) =>
      makeClaim({
        measure: "BOUNDARY",
        comparator,
        target,
        window: { end: { type: "BALLS", n: 6 } },
      });
    expect(rejectedWith(make("<", 0))).toContain("never come true");
    expect(check(make("==", 0)).ok).toBe(true);
    expect(check(make("<=", 0)).ok).toBe(true);
    expect(check(make("<", 1)).ok).toBe(true);
  });
});
