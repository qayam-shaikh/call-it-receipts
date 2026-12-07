import { describe, expect, it } from "vitest";
import {
  delayBeforeNext,
  nextOverCursor,
  overBreakMs,
  speedIntervalMs,
} from "../replay";
import type { BallEvent } from "../types";

function ball(
  idx: number,
  over: number,
  options: { last?: boolean; innings?: 1 | 2 } = {},
): BallEvent {
  return {
    idx,
    innings: options.innings ?? 1,
    over,
    ball: 1,
    legal: true,
    legalBallsInOverAfter: 1,
    isLastOfOver: options.last ?? false,
    isLastOfInnings: false,
    battingTeam: "A",
    bowlingTeam: "B",
    batter: "x",
    nonStriker: "y",
    bowler: "z",
    runsBat: 0,
    runsExtras: 0,
    runsTotal: 0,
    extrasType: null,
    isBoundary: false,
    isFour: false,
    isSix: false,
    isDot: true,
    wicket: null,
    scoreAfter: 0,
    wicketsAfter: 0,
  };
}

// Two overs of three deliveries (enough to exercise the break rule).
const EVENTS: BallEvent[] = [
  ball(0, 1),
  ball(1, 1),
  ball(2, 1, { last: true }),
  ball(3, 2),
  ball(4, 2),
  ball(5, 2, { last: true }),
];

describe("delayBeforeNext", () => {
  it("uses the base interval inside an over", () => {
    expect(delayBeforeNext(EVENTS, 1, 1)).toBe(speedIntervalMs(1));
    expect(delayBeforeNext(EVENTS, 2, 1)).toBe(speedIntervalMs(1));
  });

  it("does not delay the last ball of an over (the break comes after it)", () => {
    // cursor 2 is the delivery that ends over 1: it arrives on the base interval.
    expect(delayBeforeNext(EVENTS, 2, 1)).toBe(3000);
  });

  it("adds the over break after the last ball of an over", () => {
    // cursor 3 is the first ball of over 2; the previous delivery closed over 1.
    expect(delayBeforeNext(EVENTS, 3, 1)).toBe(3000 + 1200);
  });

  it("scales with replay speed", () => {
    expect(delayBeforeNext(EVENTS, 3, 4)).toBe(
      speedIntervalMs(4) + overBreakMs(4),
    );
    expect(delayBeforeNext(EVENTS, 4, 2)).toBe(1500);
  });

  it("handles the very first delivery and the end of the feed", () => {
    expect(delayBeforeNext(EVENTS, 0, 1)).toBe(3000);
    expect(delayBeforeNext(EVENTS, EVENTS.length, 1)).toBe(3000 + 1200);
  });
});

describe("nextOverCursor", () => {
  it("goes to the start of the next over from mid-over", () => {
    expect(nextOverCursor(EVENTS, 1)).toBe(3);
  });

  it("goes to the end of the over that is about to start", () => {
    expect(nextOverCursor(EVENTS, 3)).toBe(6);
  });

  it("returns the feed length when no deliveries remain", () => {
    expect(nextOverCursor(EVENTS, 6)).toBe(EVENTS.length);
  });
});
