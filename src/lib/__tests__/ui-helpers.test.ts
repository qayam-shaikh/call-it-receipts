import { describe, expect, it } from "vitest";
import { trapTarget } from "../focusTrap";
import { progressDots } from "../progress";
import { resolvedAnnouncement } from "../receipt";
import { sparklinePoints } from "../sparkline";

describe("trapTarget", () => {
  it("wraps Tab from the last item to the first", () => {
    expect(trapTarget(3, 2, false)).toBe(0);
  });
  it("wraps Shift+Tab from the first item to the last", () => {
    expect(trapTarget(3, 0, true)).toBe(2);
  });
  it("lets the browser move focus in the middle", () => {
    expect(trapTarget(3, 1, false)).toBeNull();
    expect(trapTarget(3, 1, true)).toBeNull();
  });
  it("pulls focus in when it is outside the items", () => {
    expect(trapTarget(3, -1, false)).toBe(0);
    expect(trapTarget(3, -1, true)).toBe(2);
  });
  it("does nothing with no focusable items", () => {
    expect(trapTarget(0, -1, false)).toBeNull();
  });
});

describe("progressDots", () => {
  it("fills one dot per ball bowled", () => {
    expect(progressDots(3, 6)).toEqual([true, true, true, false, false, false]);
  });
  it("clamps used into 0..total", () => {
    expect(progressDots(9, 4)).toEqual([true, true, true, true]);
    expect(progressDots(-2, 2)).toEqual([false, false]);
  });
  it("returns null when the window is unknown or too long to draw", () => {
    expect(progressDots(0, 0)).toBeNull();
    expect(progressDots(5, 13)).toBeNull();
    expect(progressDots(5, 2.5)).toBeNull();
  });
});

describe("sparklinePoints", () => {
  it("needs at least two values", () => {
    expect(sparklinePoints([100], 100, 20)).toBeNull();
    expect(sparklinePoints([], 100, 20)).toBeNull();
  });
  it("puts the high value at the top and the low at the bottom", () => {
    expect(sparklinePoints([100, 120], 100, 20, 0)).toBe("0,20 100,0");
  });
  it("draws a flat series mid-height", () => {
    expect(sparklinePoints([100, 100, 100], 100, 20, 0)).toBe("0,10 50,10 100,10");
  });
});

describe("resolvedAnnouncement", () => {
  const base = { status: "WON" as const };
  it("announces an early win with correct grammar", () => {
    expect(resolvedAnnouncement({ ...base, earlyByBalls: 4 })).toBe(
      "Call resolved: won, 4 balls early.",
    );
    expect(resolvedAnnouncement({ ...base, earlyByBalls: 1 })).toBe(
      "Call resolved: won, 1 ball early.",
    );
  });
  it("announces plain wins, losses, near misses and voids", () => {
    expect(resolvedAnnouncement(base)).toBe("Call resolved: won.");
    expect(resolvedAnnouncement({ status: "LOST" })).toBe("Call resolved: lost.");
    expect(resolvedAnnouncement({ status: "LOST", nearMissBy: 1 })).toBe(
      "Call resolved: lost, so close, missed by 1.",
    );
    expect(resolvedAnnouncement({ status: "VOID" })).toBe("Call resolved: void.");
  });
  it("says nothing while pending", () => {
    expect(resolvedAnnouncement({ status: "PENDING" })).toBe("");
  });
});
