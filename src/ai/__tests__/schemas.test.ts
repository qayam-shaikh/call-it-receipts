import { describe, expect, it } from "vitest";
import { GOLDEN_STATE } from "../__golden__/state";
import { MATCH_META } from "../matchMeta";
import {
  MAX_PARSE_TEXT_LENGTH,
  clipCopy,
  matchStateSchema,
  normalizeText,
  parseRequestSchema,
  rejectClaimArgsSchema,
  stateMatchesMeta,
  submitClaimArgsSchema,
} from "../schemas";

describe("parse input schema", () => {
  it("strips control characters, collapses whitespace and trims", () => {
    expect(normalizeText("  no\u0000 boundary\n till\t17  ")).toBe(
      "no boundary till 17",
    );

    const parsed = parseRequestSchema.safeParse({
      text: "  Rauf\u0007 gets\n him  ",
      state: GOLDEN_STATE,
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.text).toBe("Rauf gets him");
  });

  it("enforces 3..200 characters after normalization", () => {
    const short = parseRequestSchema.safeParse({
      text: "a\u0000b",
      state: GOLDEN_STATE,
    });
    expect(short.success).toBe(true);

    expect(
      parseRequestSchema.safeParse({ text: "  a  ", state: GOLDEN_STATE })
        .success,
    ).toBe(false);

    expect(
      parseRequestSchema.safeParse({
        text: "x".repeat(MAX_PARSE_TEXT_LENGTH + 1),
        state: GOLDEN_STATE,
      }).success,
    ).toBe(false);
  });

  it("rejects a missing or malformed match state", () => {
    expect(parseRequestSchema.safeParse({ text: "next ball six" }).success).toBe(
      false,
    );

    expect(
      parseRequestSchema.safeParse({
        text: "next ball six",
        state: { ...GOLDEN_STATE, innings: 3 },
      }).success,
    ).toBe(false);

    expect(
      parseRequestSchema.safeParse({
        text: "next ball six",
        state: { ...GOLDEN_STATE, legalBallsInOver: 7 },
      }).success,
    ).toBe(false);
  });
});

describe("state/meta consistency", () => {
  it("accepts the golden state and rejects forged identity fields", () => {
    const parsed = matchStateSchema.parse(GOLDEN_STATE);
    expect(stateMatchesMeta(parsed, MATCH_META)).toBe(true);

    expect(
      stateMatchesMeta(
        { ...parsed, roster: { ...parsed.roster, India: ["V Kohli"] } },
        MATCH_META,
      ),
    ).toBe(false);

    expect(
      stateMatchesMeta({ ...parsed, striker: "Babar Azam" }, MATCH_META),
    ).toBe(false);

    expect(
      stateMatchesMeta({ ...parsed, bowler: "V Kohli" }, MATCH_META),
    ).toBe(false);

    expect(
      stateMatchesMeta({ ...parsed, target: 161 }, MATCH_META),
    ).toBe(false);
  });

  it("rejects a target in the first innings", () => {
    const state = matchStateSchema.parse({
      ...GOLDEN_STATE,
      innings: 1,
      target: undefined,
      battingTeam: "Pakistan",
      bowlingTeam: "India",
      striker: "Babar Azam",
      nonStriker: "Mohammad Rizwan",
      bowler: "B Kumar",
      batterRuns: { "Babar Azam": 10, "Mohammad Rizwan": 5 },
    });
    expect(stateMatchesMeta(state, MATCH_META)).toBe(true);

    const withTarget = matchStateSchema.parse({
      ...state,
      target: 160,
    });
    expect(stateMatchesMeta(withTarget, MATCH_META)).toBe(false);
  });
});

describe("model tool schemas", () => {
  const validClaim = {
    measure: "SIX",
    filters: {},
    comparator: ">=",
    target: 1,
    window: { end: { type: "BALLS", n: 1 } },
    countFrom: "LOCK",
  };

  it("clips copy to the documented lengths and keeps three assumptions", () => {
    const parsed = submitClaimArgsSchema.safeParse({
      claim: validClaim,
      interpretation: `  ${"a".repeat(200)}  `,
      confidence: 0.9,
      assumptions: [" one ", "two", "three", "four"],
    });

    expect(parsed.success).toBe(false);

    const withThree = submitClaimArgsSchema.safeParse({
      claim: validClaim,
      interpretation: "A six off the next legal ball.",
      confidence: 0.9,
      assumptions: [" one ", "two", "three"],
    });
    expect(withThree.success).toBe(true);
    if (withThree.success) {
      expect(withThree.data.assumptions).toEqual(["one", "two", "three"]);
    }

    const clipped = submitClaimArgsSchema.safeParse({
      claim: validClaim,
      interpretation: "word ".repeat(80),
      confidence: 0.9,
      assumptions: [],
    });
    expect(clipped.success).toBe(true);
    if (clipped.success) {
      expect(clipped.data.interpretation.length).toBeLessThanOrEqual(140);
      expect(clipped.data.interpretation.endsWith("…")).toBe(true);
    }
  });

  it("rejects out-of-range confidence and unknown reject reasons", () => {
    expect(
      submitClaimArgsSchema.safeParse({
        claim: validClaim,
        interpretation: "A six.",
        confidence: 1.2,
        assumptions: [],
      }).success,
    ).toBe(false);

    expect(
      rejectClaimArgsSchema.safeParse({
        reason: "BETTING",
        message: "No.",
        suggestions: [],
      }).success,
    ).toBe(false);

    const clipped = rejectClaimArgsSchema.safeParse({
      reason: "UNVERIFIABLE",
      message: "word ".repeat(40),
      suggestions: ["one"],
    });
    expect(clipped.success).toBe(true);
    if (clipped.success) {
      expect(clipped.data.message.length).toBeLessThanOrEqual(120);
    }
  });

  it("clipCopy never exceeds the cap", () => {
    for (const max of [10, 20, 120, 140]) {
      const value = clipCopy("a ".repeat(100), max);
      expect(value.length).toBeLessThanOrEqual(max);
    }
  });
});
