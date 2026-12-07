import { describe, expect, it } from "vitest";
import {
  MAX_CHANCE,
  MIN_CHANCE,
  boldnessForChance,
  estimateChance,
} from "../chance";
import {
  applyResult,
  createInitialProfile,
  iqDeltaFor,
  iqTitle,
  winRate,
} from "../scoring";
import { makeClaim, makeState } from "./fixtures";

describe("§15 chance", () => {
  it("21. Binomial(6, 0.05) matches the known tail and clamps to [0.02, 0.98]", () => {
    const state = makeState();
    const atLeastOne = estimateChance(
      makeClaim({
        measure: "WICKET",
        comparator: ">=",
        target: 1,
        window: { end: { type: "BALLS", n: 6 } },
      }),
      state,
    );
    const exactlyZero = estimateChance(
      makeClaim({
        measure: "WICKET",
        comparator: "==",
        target: 0,
        window: { end: { type: "BALLS", n: 6 } },
      }),
      state,
    );

    expect(Math.abs(atLeastOne - 0.265)).toBeLessThan(0.003);
    expect(atLeastOne + exactlyZero).toBeCloseTo(1, 6);

    const tooRare = estimateChance(
      makeClaim({
        measure: "WICKET",
        comparator: "==",
        target: 10,
        window: { end: { type: "BALLS", n: 6 } },
      }),
      state,
    );
    const tooCommon = estimateChance(
      makeClaim({
        measure: "WICKET",
        comparator: "<=",
        target: 6,
        window: { end: { type: "BALLS", n: 6 } },
      }),
      state,
    );

    expect(tooRare).toBe(MIN_CHANCE);
    expect(tooCommon).toBe(MAX_CHANCE);
  });

  it("22. the normal approximation is monotonic in the runs target", () => {
    const state = makeState();
    let previous = 1;
    for (let target = 1; target <= 40; target += 1) {
      const chance = estimateChance(
        makeClaim({
          measure: "RUNS_BAT",
          filters: { batter: "V Kohli" },
          comparator: ">=",
          target,
          window: { end: { type: "BALLS", n: 30 } },
        }),
        state,
      );
      expect(chance).toBeLessThanOrEqual(previous);
      previous = chance;
    }
  });

  it("maps chance to boldness at the documented boundaries", () => {
    expect(boldnessForChance(0.249)).toBe("Moonshot");
    expect(boldnessForChance(0.25)).toBe("Spicy");
    expect(boldnessForChance(0.6)).toBe("Spicy");
    expect(boldnessForChance(0.601)).toBe("Safe");
  });
});

describe("§15 scoring", () => {
  it("23. IQ deltas match the examples and clamp at 40 and 200", () => {
    expect(iqDeltaFor("WON", 0.1)).toBe(27);
    expect(iqDeltaFor("WON", 0.8)).toBe(6);
    expect(iqDeltaFor("LOST", 0.8)).toBe(-24);
    expect(iqDeltaFor("LOST", 0.1)).toBe(-3);
    expect(iqDeltaFor("VOID", 0.5)).toBe(0);

    const floorProfile = { ...createInitialProfile(), callIQ: 40 };
    const lostAtFloor = applyResult(floorProfile, "LOST", 0.1);
    expect(lostAtFloor.iqDelta).toBe(-3);
    expect(lostAtFloor.profile.callIQ).toBe(40);

    const ceilingProfile = { ...createInitialProfile(), callIQ: 200 };
    const wonAtCeiling = applyResult(ceilingProfile, "WON", 0.1);
    expect(wonAtCeiling.iqDelta).toBe(27);
    expect(wonAtCeiling.profile.callIQ).toBe(200);
  });

  it("24. streaks increment, reset and survive a void; best streak is tracked", () => {
    let profile = createInitialProfile();

    profile = applyResult(profile, "WON", 0.5).profile;
    expect(profile.streak).toBe(1);
    expect(profile.bestStreak).toBe(1);

    profile = applyResult(profile, "WON", 0.5).profile;
    expect(profile.streak).toBe(2);
    expect(profile.bestStreak).toBe(2);
    expect(profile.callIQ).toBe(130);

    profile = applyResult(profile, "LOST", 0.5).profile;
    expect(profile.streak).toBe(0);
    expect(profile.bestStreak).toBe(2);
    expect(profile.callIQ).toBe(115);

    profile = applyResult(profile, "VOID", 0.5).profile;
    expect(profile.streak).toBe(0);
    expect(profile.bestStreak).toBe(2);
    expect(profile.callIQ).toBe(115);
    expect(profile.void).toBe(1);

    profile = applyResult(profile, "WON", 0.5).profile;
    expect(profile.streak).toBe(1);
    expect(profile.won).toBe(3);
    expect(profile.lost).toBe(1);
    expect(profile.iqHistory).toEqual([100, 115, 130, 115, 115, 130]);
    expect(winRate(profile)).toBeCloseTo(3 / 4, 6);
  });

  it("assigns the documented titles at every boundary", () => {
    expect(iqTitle(40)).toBe("Tailender");
    expect(iqTitle(84)).toBe("Tailender");
    expect(iqTitle(85)).toBe("Nightwatchman");
    expect(iqTitle(99)).toBe("Nightwatchman");
    expect(iqTitle(100)).toBe("Middle Order");
    expect(iqTitle(114)).toBe("Middle Order");
    expect(iqTitle(115)).toBe("Opener");
    expect(iqTitle(134)).toBe("Opener");
    expect(iqTitle(135)).toBe("Finisher");
    expect(iqTitle(159)).toBe("Finisher");
    expect(iqTitle(160)).toBe("Match Oracle");
    expect(iqTitle(200)).toBe("Match Oracle");
  });
});
