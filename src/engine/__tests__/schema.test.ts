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
