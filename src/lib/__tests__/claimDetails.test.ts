import { describe, expect, it } from "vitest";
import { adjustedInterpretation, claimDetails, tweakEndOver } from "../claimDetails";
import { makeClaim, makeState } from "../../engine/__tests__/fixtures";

describe("claimDetails", () => {
  it("renders What, Until and only an applicable Who chip", () => {
    const claim = makeClaim({
      measure: "WICKET",
      filters: { bowler: "Haris Rauf", dismissedBatter: "V Kohli" },
      comparator: ">=",
      target: 1,
      window: { end: { type: "OVER_END", innings: 2, over: 16 } },
    });

    expect(claimDetails(claim)).toEqual([
      { label: "What", value: "wicket >= 1" },
      { label: "Until", value: "Through over 16" },
      { label: "Who", value: "V Kohli · Haris Rauf" },
    ]);
  });
});

describe("tweakEndOver", () => {
  it("moves an over-end window while preserving its other claim fields", () => {
    const claim = makeClaim({
      measure: "BOUNDARY", comparator: "==", target: 0, window: { end: { type: "OVER_END", innings: 2, over: 16 } },
    });
    const changed = tweakEndOver(claim, makeState({ over: 14 }), -1);

    expect(changed?.window.end).toEqual({ type: "OVER_END", innings: 2, over: 15 });
    expect(changed?.measure).toBe(claim.measure);
  });

  it("does not create a past, closed or reversed window", () => {
    const state = makeState({ over: 14, legalBallsInOver: 6 });
    const current = makeClaim({
      measure: "BOUNDARY", comparator: "==", target: 0, window: { end: { type: "OVER_END", innings: 2, over: 15 } },
    });
    const ranged = makeClaim({
      measure: "BOUNDARY", comparator: "==", target: 0, window: {
        end: { type: "OVER_END", innings: 2, over: 16 },
        fromOver: 16,
      },
    });

    expect(tweakEndOver(current, state, -1)).toBeNull();
    expect(tweakEndOver(ranged, makeState({ over: 14 }), -1)).toBeNull();
    expect(tweakEndOver(current, makeState({ over: 20 }), 1)).toBeNull();
  });
});

describe("adjustedInterpretation", () => {
  it("notes the new over and replaces an earlier note", () => {
    const once = adjustedInterpretation("No boundary till the 17th.", 16);
    expect(once).toBe("No boundary till the 17th. (adjusted: through over 16)");
    expect(adjustedInterpretation(once, 17)).toBe(
      "No boundary till the 17th. (adjusted: through over 17)",
    );
  });
});
