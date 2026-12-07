import { describe, expect, it } from "vitest";
import { evaluate } from "../evaluate";
import type { Claim } from "../types";
import {
  META,
  type BallSpec,
  buildEvents,
  dots,
  makeClaim,
  overStart,
} from "./fixtures";

describe("§15 evaluate", () => {
  it("1. WICKET >= 1 in the rest of the over resolves WON on the third legal ball", () => {
    const events = buildEvents([
      {
        innings: 1,
        battingTeam: "Pakistan",
        bowlingTeam: "India",
        overs: [
          [
            {},
            {},
            {
              wicket: { playerOut: "Babar Azam", kind: "bowled" },
            },
            {},
            {},
            {},
          ],
        ],
      },
    ]);
    const claim = makeClaim({
      measure: "WICKET",
      comparator: ">=",
      target: 1,
      window: { end: { type: "OVER_END", innings: 1, over: 1 } },
    });

    const result = evaluate(claim, events, 0, events.length, META);

    expect(result.status).toBe("WON");
    expect(result.value).toBe(1);
    expect(result.earlyByBalls).toBe(3);
    expect(result.resolvedAtIdx).toBe(2);
    expect(result.windowClosed).toBe(false);
  });

  it("2. BOUNDARY == 0 loses immediately when a four lands on ball 2", () => {
    const events = buildEvents([
      {
        innings: 1,
        battingTeam: "Pakistan",
        bowlingTeam: "India",
        overs: [[{}, { runsBat: 4 }, {}, {}, {}, {}]],
      },
    ]);
    const claim = makeClaim({
      measure: "BOUNDARY",
      comparator: "==",
      target: 0,
      window: { end: { type: "OVER_END", innings: 1, over: 1 } },
    });

    const result = evaluate(claim, events, 0, events.length, META);

    expect(result.status).toBe("LOST");
    expect(result.value).toBe(1);
    expect(result.resolvedAtIdx).toBe(1);
    expect(result.windowClosed).toBe(false);
  });

  it("3. BOUNDARY == 0 through a full over wins exactly at the last delivery", () => {
    const events = buildEvents([
      {
        innings: 1,
        battingTeam: "Pakistan",
        bowlingTeam: "India",
        overs: [[{}, { runsBat: 1 }, {}, {}, {}, {}]],
      },
    ]);
    const claim = makeClaim({
      measure: "BOUNDARY",
      comparator: "==",
      target: 0,
      window: { end: { type: "OVER_END", innings: 1, over: 1 } },
    });

    const result = evaluate(claim, events, 0, events.length, META);

    expect(result.status).toBe("WON");
    expect(result.value).toBe(0);
    expect(result.windowClosed).toBe(true);
    expect(result.resolvedAtIdx).toBe(5);
    expect(result.earlyByBalls).toBeUndefined();
  });

  it("4. a wide does not consume a BALLS(1) window: wide then six wins", () => {
    const events = buildEvents([
      {
        innings: 1,
        battingTeam: "Pakistan",
        bowlingTeam: "India",
        overs: [[{ extrasType: "wides", runsExtras: 1 }, { runsBat: 6 }]],
      },
    ]);
    const claim = makeClaim({
      measure: "SIX",
      comparator: ">=",
      target: 1,
      window: { end: { type: "BALLS", n: 1 } },
    });

    const afterWide = evaluate(claim, events, 0, 1, META);
    expect(afterWide.status).toBe("PENDING");
    expect(afterWide.progress.legalBallsUsed).toBe(0);

    const afterSix = evaluate(claim, events, 0, 2, META);
    expect(afterSix.status).toBe("WON");
    expect(afterSix.value).toBe(1);
    expect(afterSix.resolvedAtIdx).toBe(1);
    expect(afterSix.windowClosed).toBe(true);
  });

  it("5. a no-ball counts for NO_BALL but not as a legal ball for BALLS(n)", () => {
    const events = buildEvents([
      {
        innings: 1,
        battingTeam: "Pakistan",
        bowlingTeam: "India",
        overs: [[{ extrasType: "noballs", runsExtras: 1 }, {}]],
      },
    ]);
    const claim = makeClaim({
      measure: "NO_BALL",
      comparator: ">=",
      target: 2,
      window: { end: { type: "BALLS", n: 1 } },
    });

    const afterNoBall = evaluate(claim, events, 0, 1, META);
    expect(afterNoBall.status).toBe("PENDING");
    expect(afterNoBall.value).toBe(1);
    expect(afterNoBall.progress.legalBallsUsed).toBe(0);

    const afterLegalBall = evaluate(claim, events, 0, 2, META);
    expect(afterLegalBall.status).toBe("LOST");
    expect(afterLegalBall.value).toBe(1);
    expect(afterLegalBall.windowClosed).toBe(true);
    expect(afterLegalBall.resolvedAtIdx).toBe(1);
  });

  it("6. deliveries before lockCursor never count", () => {
    const events = buildEvents([
      {
        innings: 1,
        battingTeam: "Pakistan",
        bowlingTeam: "India",
        overs: [
          [
            { wicket: { playerOut: "Babar Azam", kind: "bowled" } },
            {},
            {},
            {},
            {},
            {},
          ],
        ],
      },
    ]);
    const claim = makeClaim({
      measure: "WICKET",
      comparator: ">=",
      target: 1,
      window: { end: { type: "OVER_END", innings: 1, over: 1 } },
    });

    const result = evaluate(claim, events, 1, events.length, META);

    expect(result.status).toBe("LOST");
    expect(result.value).toBe(0);
    expect(result.windowClosed).toBe(true);
    expect(result.resolvedAtIdx).toBe(5);
  });

  it("7. an innings ending early closes a longer over window", () => {
    const overs: ReturnType<typeof dots>[] = [];
    for (let over = 0; over < 17; over += 1) overs.push(dots(6));
    overs.push([
      {},
      {},
      {
        wicket: { playerOut: "Babar Azam", kind: "run out" },
      },
      {},
      {},
      {},
    ]);
    const events = buildEvents([
      {
        innings: 1,
        battingTeam: "Pakistan",
        bowlingTeam: "India",
        overs,
      },
    ]);
    const claim = makeClaim({
      measure: "BOUNDARY",
      comparator: "<=",
      target: 0,
      window: { end: { type: "OVER_END", innings: 1, over: 20 } },
    });

    const lock = overStart(events, 1, 18);
    const result = evaluate(claim, events, lock, events.length, META);

    expect(result.status).toBe("WON");
    expect(result.value).toBe(0);
    expect(result.windowClosed).toBe(true);
    expect(result.resolvedAtIdx).toBe(events.length - 1);
    expect(events[events.length - 1].isLastOfInnings).toBe(true);
  });

  it("8. RUNS_BAT with an INNINGS_START baseline counts the batter's earlier runs", () => {
    const events = buildEvents([
      {
        innings: 1,
        battingTeam: "Pakistan",
        bowlingTeam: "India",
        overs: [
          dots(6, { runsBat: 6 }),
          [{ runsBat: 4 }, {}, {}, {}, {}, {}],
          [{ runsBat: 6 }, { runsBat: 4 }, {}, {}, {}, {}],
        ],
      },
    ]);
    const claim = makeClaim({
      measure: "RUNS_BAT",
      filters: { batter: "Babar Azam" },
      comparator: ">=",
      target: 50,
      window: { end: { type: "INNINGS_END" } },
      countFrom: "INNINGS_START",
    });

    const lock = overStart(events, 1, 3);
    const result = evaluate(claim, events, lock, lock + 2, META);

    expect(result.status).toBe("WON");
    expect(result.value).toBe(50);
    expect(result.resolvedAtIdx).toBe(lock + 1);
    expect(result.earlyByBalls).toBeUndefined();
  });

  it("9. a BATTER_OUT window that closes on 47 is a near miss by 3", () => {
    const events = buildEvents([
      {
        innings: 1,
        battingTeam: "Pakistan",
        bowlingTeam: "India",
        overs: [
          dots(6, { runsBat: 6 }),
          [
            { runsBat: 6 },
            { runsBat: 4 },
            { runsBat: 1 },
            { wicket: { playerOut: "Babar Azam", kind: "bowled" } },
            {},
            {},
          ],
        ],
      },
    ]);
    const claim = makeClaim({
      measure: "RUNS_BAT",
      filters: { batter: "Babar Azam" },
      comparator: ">=",
      target: 50,
      window: { end: { type: "BATTER_OUT", batter: "Babar Azam" } },
      countFrom: "INNINGS_START",
    });

    const result = evaluate(claim, events, 0, events.length, META);

    expect(result.status).toBe("LOST");
    expect(result.value).toBe(47);
    expect(result.nearMissBy).toBe(3);
    expect(result.windowClosed).toBe(true);
    expect(result.resolvedAtIdx).toBe(9);
  });

  it("10. a run-out is ignored by WICKET {bowler} but counted by plain WICKET", () => {
    const events = buildEvents([
      {
        innings: 1,
        battingTeam: "Pakistan",
        bowlingTeam: "India",
        overs: [
          [
            {},
            {
              wicket: {
                playerOut: "Babar Azam",
                kind: "run out",
                creditedToBowler: false,
              },
            },
            {},
            {},
            {},
            {},
          ],
        ],
      },
    ]);
    const window = { end: { type: "OVER_END" as const, innings: 1 as const, over: 1 } };

    const bowlerClaim = makeClaim({
      measure: "WICKET",
      filters: { bowler: "B Kumar" },
      comparator: ">=",
      target: 1,
      window,
    });
    const plainClaim = makeClaim({
      measure: "WICKET",
      comparator: ">=",
      target: 1,
      window,
    });

    const bowlerResult = evaluate(bowlerClaim, events, 0, events.length, META);
    expect(bowlerResult.status).toBe("LOST");
    expect(bowlerResult.value).toBe(0);

    const plainResult = evaluate(plainClaim, events, 0, events.length, META);
    expect(plainResult.status).toBe("WON");
    expect(plainResult.value).toBe(1);
    expect(plainResult.resolvedAtIdx).toBe(1);
    expect(plainResult.earlyByBalls).toBe(4);
  });

  it("11. retired hurt is never a wicket", () => {
    const events = buildEvents([
      {
        innings: 1,
        battingTeam: "Pakistan",
        bowlingTeam: "India",
        overs: [
          [
            {},
            {
              wicket: { playerOut: "Babar Azam", kind: "retired hurt" },
            },
            {},
            {},
            {},
            {},
          ],
        ],
      },
    ]);
    const claim = makeClaim({
      measure: "WICKET",
      comparator: ">=",
      target: 1,
      window: { end: { type: "OVER_END", innings: 1, over: 1 } },
    });

    const result = evaluate(claim, events, 0, events.length, META);

    expect(result.status).toBe("LOST");
    expect(result.value).toBe(0);
  });

  it("12. a four flagged non_boundary is not a boundary or a four", () => {
    const events = buildEvents([
      {
        innings: 1,
        battingTeam: "Pakistan",
        bowlingTeam: "India",
        overs: [
          [
            {},
            { runsBat: 4, nonBoundary: true },
            {},
            {},
            {},
            {},
          ],
        ],
      },
    ]);
    const window = { end: { type: "OVER_END" as const, innings: 1 as const, over: 1 } };

    const boundary = evaluate(
      makeClaim({
        measure: "BOUNDARY",
        comparator: "==",
        target: 0,
        window,
      }),
      events,
      0,
      events.length,
      META,
    );
    expect(boundary.status).toBe("WON");
    expect(boundary.value).toBe(0);

    const four = evaluate(
      makeClaim({
        measure: "FOUR",
        comparator: ">=",
        target: 1,
        window,
      }),
      events,
      0,
      events.length,
      META,
    );
    expect(four.status).toBe("LOST");
    expect(four.value).toBe(0);
  });

  it("13. WIDE == 1 loses on the second wide and wins with exactly one at close", () => {
    const twoWides = buildEvents([
      {
        innings: 1,
        battingTeam: "Pakistan",
        bowlingTeam: "India",
        overs: [
          [
            { extrasType: "wides", runsExtras: 1 },
            { extrasType: "wides", runsExtras: 1 },
            {},
            {},
            {},
            {},
            {},
            {},
          ],
        ],
      },
    ]);
    const window = { end: { type: "OVER_END" as const, innings: 1 as const, over: 1 } };

    const lost = evaluate(
      makeClaim({
        measure: "WIDE",
        comparator: "==",
        target: 1,
        window,
      }),
      twoWides,
      0,
      2,
      META,
    );
    expect(lost.status).toBe("LOST");
    expect(lost.value).toBe(2);
    expect(lost.resolvedAtIdx).toBe(1);
    expect(lost.windowClosed).toBe(false);

    const oneWide = buildEvents([
      {
        innings: 1,
        battingTeam: "Pakistan",
        bowlingTeam: "India",
        overs: [
          [
            { extrasType: "wides", runsExtras: 1 },
            {},
            {},
            {},
            {},
            {},
            {},
          ],
        ],
      },
    ]);
    const won = evaluate(
      makeClaim({
        measure: "WIDE",
        comparator: "==",
        target: 1,
        window,
      }),
      oneWide,
      0,
      oneWide.length,
      META,
    );
    expect(won.status).toBe("WON");
    expect(won.value).toBe(1);
    expect(won.windowClosed).toBe(true);
    expect(won.resolvedAtIdx).toBe(oneWide.length - 1);
  });

  it("14. SIX <= 1 stays pending until close, then loses on the second six", () => {
    const oneSix = buildEvents([
      {
        innings: 1,
        battingTeam: "Pakistan",
        bowlingTeam: "India",
        overs: [[{ runsBat: 6 }, {}, {}, {}, {}, {}]],
      },
    ]);
    const window = { end: { type: "OVER_END" as const, innings: 1 as const, over: 1 } };
    const claim = makeClaim({
      measure: "SIX",
      comparator: "<=",
      target: 1,
      window,
    });

    const pending = evaluate(claim, oneSix, 0, 1, META);
    expect(pending.status).toBe("PENDING");

    const won = evaluate(claim, oneSix, 0, oneSix.length, META);
    expect(won.status).toBe("WON");
    expect(won.value).toBe(1);
    expect(won.windowClosed).toBe(true);

    const twoSixes = buildEvents([
      {
        innings: 1,
        battingTeam: "Pakistan",
        bowlingTeam: "India",
        overs: [[{ runsBat: 6 }, { runsBat: 6 }, {}, {}, {}, {}]],
      },
    ]);
    const lost = evaluate(claim, twoSixes, 0, twoSixes.length, META);
    expect(lost.status).toBe("LOST");
    expect(lost.value).toBe(2);
    expect(lost.resolvedAtIdx).toBe(1);
    expect(lost.windowClosed).toBe(false);
  });

  it("15. fromOver ignores deliveries in earlier overs", () => {
    const events = buildEvents([
      {
        innings: 1,
        battingTeam: "Pakistan",
        bowlingTeam: "India",
        overs: [
          [{ runsBat: 6 }, {}, {}, {}, {}, {}],
          dots(6),
          dots(6),
        ],
      },
    ]);
    const claim = makeClaim({
      measure: "SIX",
      comparator: ">=",
      target: 1,
      window: {
        end: { type: "OVER_END", innings: 1, over: 3 },
        fromOver: 3,
      },
    });

    const result = evaluate(claim, events, 0, events.length, META);

    expect(result.status).toBe("LOST");
    expect(result.value).toBe(0);
    expect(result.progress.legalBallsUsed).toBe(6);
    expect(result.progress.legalBallsTotal).toBe(6);
  });

  it("16. MATCH_RESULT wins, loses, or voids at the last delivery", () => {
    const events = buildEvents([
      {
        innings: 1,
        battingTeam: "Pakistan",
        bowlingTeam: "India",
        overs: [dots(6)],
      },
      {
        innings: 2,
        battingTeam: "India",
        bowlingTeam: "Pakistan",
        overs: [[{ runsBat: 1 }, { runsBat: 1 }, { runsBat: 1 }, { runsBat: 1 }, { runsBat: 1 }, { runsBat: 1 }]],
      },
    ]);
    const claim = (target: string) =>
      makeClaim({
        measure: "MATCH_RESULT",
        comparator: "==",
        target,
        window: { end: { type: "MATCH_END" } },
      });

    const pending = evaluate(claim("India"), events, 0, events.length - 1, META);
    expect(pending.status).toBe("PENDING");
    expect(pending.windowClosed).toBe(false);

    const won = evaluate(claim("India"), events, 0, events.length, META);
    expect(won.status).toBe("WON");
    expect(won.value).toBe(1);
    expect(won.windowClosed).toBe(true);
    expect(won.resolvedAtIdx).toBe(events.length - 1);

    const lost = evaluate(claim("Pakistan"), events, 0, events.length, META);
    expect(lost.status).toBe("LOST");
    expect(lost.value).toBe(0);

    const voided = evaluate(
      claim("India"),
      events,
      0,
      events.length,
      { ...META, winner: null, resultText: "No result" },
    );
    expect(voided.status).toBe("VOID");
    expect(voided.windowClosed).toBe(true);
  });

  it("17. re-evaluating with a larger cursor keeps the original resolution", () => {
    const events = buildEvents([
      {
        innings: 1,
        battingTeam: "Pakistan",
        bowlingTeam: "India",
        overs: [
          [
            {},
            {},
            {
              wicket: { playerOut: "Babar Azam", kind: "bowled" },
            },
            {},
            {},
            {},
          ],
          dots(6),
          dots(6),
        ],
      },
    ]);
    const claim = makeClaim({
      measure: "WICKET",
      comparator: ">=",
      target: 1,
      window: { end: { type: "OVER_END", innings: 1, over: 1 } },
    });

    const early = evaluate(claim, events, 0, 3, META);
    const late = evaluate(claim, events, 0, events.length, META);

    expect(early.status).toBe("WON");
    expect(late.status).toBe(early.status);
    expect(late.resolvedAtIdx).toBe(early.resolvedAtIdx);
    expect(late.value).toBe(early.value);
    expect(late.earlyByBalls).toBe(early.earlyByBalls);
  });

  it("18. dismissedBatter matches a non-striker run-out, and dismissalKinds filters", () => {
    const events = buildEvents([
      {
        innings: 2,
        battingTeam: "India",
        bowlingTeam: "Pakistan",
        overs: [
          [
            {},
            {
              wicket: { playerOut: "HH Pandya", kind: "run out" },
            },
            {},
            {},
            {},
            {},
          ],
        ],
      },
    ]);
    const window = { end: { type: "OVER_END" as const, innings: 2 as const, over: 1 } };
    const runOut = makeClaim({
      measure: "WICKET",
      filters: { dismissedBatter: "HH Pandya" },
      comparator: ">=",
      target: 1,
      window,
    });
    const otherBatter = makeClaim({
      measure: "WICKET",
      filters: { dismissedBatter: "V Kohli" },
      comparator: ">=",
      target: 1,
      window,
    });
    const runOutKind = makeClaim({
      measure: "WICKET",
      filters: { dismissalKinds: ["run out"] },
      comparator: ">=",
      target: 1,
      window,
    });
    const bowledKind = makeClaim({
      measure: "WICKET",
      filters: { dismissalKinds: ["bowled"] },
      comparator: ">=",
      target: 1,
      window,
    });

    expect(evaluate(runOut, events, 0, events.length, META).status).toBe("WON");
    expect(evaluate(otherBatter, events, 0, events.length, META).status).toBe(
      "LOST",
    );
    expect(evaluate(runOutKind, events, 0, events.length, META).status).toBe(
      "WON",
    );
    expect(evaluate(bowledKind, events, 0, events.length, META).status).toBe(
      "LOST",
    );
  });

  it("19. a leg-bye single and a wide are not dots", () => {
    const events = buildEvents([
      {
        innings: 1,
        battingTeam: "Pakistan",
        bowlingTeam: "India",
        overs: [
          [
            { extrasType: "legbyes", runsExtras: 1 },
            { extrasType: "wides", runsExtras: 1 },
          ],
        ],
      },
    ]);
    const noDots = evaluate(
      makeClaim({
        measure: "DOT",
        comparator: "==",
        target: 0,
        window: { end: { type: "OVER_END", innings: 1, over: 1 } },
      }),
      events,
      0,
      events.length,
      META,
    );
    expect(noDots.status).toBe("WON");
    expect(noDots.value).toBe(0);

    const wideThenDot = buildEvents([
      {
        innings: 1,
        battingTeam: "Pakistan",
        bowlingTeam: "India",
        overs: [[{ extrasType: "wides", runsExtras: 1 }, {}]],
      },
    ]);
    const dotClaim = makeClaim({
      measure: "DOT",
      comparator: ">=",
      target: 1,
      window: { end: { type: "BALLS", n: 1 } },
    });
    expect(evaluate(dotClaim, wideThenDot, 0, 1, META).status).toBe("PENDING");
    const afterDot = evaluate(dotClaim, wideThenDot, 0, 2, META);
    expect(afterDot.status).toBe("WON");
    expect(afterDot.value).toBe(1);
  });

  it("20. an over with a wide still closes OVER_END on its last delivery", () => {
    const events = buildEvents([
      {
        innings: 1,
        battingTeam: "Pakistan",
        bowlingTeam: "India",
        overs: [[{}, { extrasType: "wides", runsExtras: 1 }, {}, {}, {}, {}, {}]],
      },
    ]);
    const claim = makeClaim({
      measure: "BOUNDARY",
      comparator: "==",
      target: 0,
      window: { end: { type: "OVER_END", innings: 1, over: 1 } },
    });

    expect(events).toHaveLength(7);
    expect(events[6].isLastOfOver).toBe(true);

    const beforeLast = evaluate(claim, events, 0, 6, META);
    expect(beforeLast.status).toBe("PENDING");
    expect(beforeLast.windowClosed).toBe(false);
    expect(beforeLast.progress.legalBallsUsed).toBe(5);

    const atLast = evaluate(claim, events, 0, 7, META);
    expect(atLast.status).toBe("WON");
    expect(atLast.windowClosed).toBe(true);
    expect(atLast.resolvedAtIdx).toBe(6);
  });
});

describe("§15 evaluate extras", () => {
  it("supports > and < comparators", () => {
    const events = buildEvents([
      {
        innings: 1,
        battingTeam: "Pakistan",
        bowlingTeam: "India",
        overs: [[{ runsBat: 4 }, {}, {}, {}, {}, {}]],
      },
    ]);

    const greater = evaluate(
      makeClaim({
        measure: "WICKET",
        comparator: ">",
        target: 0,
        window: { end: { type: "OVER_END", innings: 1, over: 1 } },
      }),
      events,
      0,
      events.length,
      META,
    );
    expect(greater.status).toBe("LOST");

    const less = evaluate(
      makeClaim({
        measure: "SIX",
        comparator: "<",
        target: 1,
        window: { end: { type: "OVER_END", innings: 1, over: 1 } },
      }),
      events,
      0,
      events.length,
      META,
    );
    expect(less.status).toBe("WON");

    const lessLost = evaluate(
      makeClaim({
        measure: "BOUNDARY",
        comparator: "<",
        target: 1,
        window: { end: { type: "OVER_END", innings: 1, over: 1 } },
      }),
      events,
      0,
      events.length,
      META,
    );
    expect(lessLost.status).toBe("LOST");
    expect(lessLost.resolvedAtIdx).toBe(0);
  });

  it("sums RUNS_TOTAL with an innings-start baseline", () => {
    const events = buildEvents([
      {
        innings: 1,
        battingTeam: "Pakistan",
        bowlingTeam: "India",
        overs: [
          [
            { runsBat: 4 },
            { runsBat: 2 },
            { runsBat: 1 },
            {},
            {},
            {},
          ],
        ],
      },
    ]);
    const claim = makeClaim({
      measure: "RUNS_TOTAL",
      filters: { battingTeam: "Pakistan" },
      comparator: ">=",
      target: 7,
      window: { end: { type: "INNINGS_END" } },
      countFrom: "INNINGS_START",
    });

    const result = evaluate(claim, events, 0, events.length, META);
    expect(result.status).toBe("WON");
    expect(result.value).toBe(7);
    expect(result.windowClosed).toBe(false);
    expect(result.resolvedAtIdx).toBe(2);
  });

  it("handles a lock at the end of the feed without reading a future event", () => {
    const events = buildEvents([
      {
        innings: 1,
        battingTeam: "Pakistan",
        bowlingTeam: "India",
        overs: [dots(6)],
      },
    ]);
    const claim = makeClaim({
      measure: "BOUNDARY",
      comparator: "==",
      target: 0,
      window: { end: { type: "BALLS", n: 6 } },
    });

    const result = evaluate(claim, events, events.length, events.length, META);
    expect(result.status).toBe("PENDING");
    expect(result.value).toBe(0);
    expect(result.progress.legalBallsUsed).toBe(0);
  });
});

describe("nearMissBy (T7)", () => {
  const overOne = { type: "OVER_END", innings: 1, over: 1 } as const;

  function overResult(balls: BallSpec[], claim: Claim) {
    const events = buildEvents([
      {
        innings: 1,
        battingTeam: "Pakistan",
        bowlingTeam: "India",
        overs: [balls],
      },
    ]);
    return evaluate(claim, events, 0, events.length, META);
  }

  const six: BallSpec = { runsBat: 6 };
  const four: BallSpec = { runsBat: 4 };

  it(">= : a small closed shortfall is a near miss", () => {
    const result = overResult(
      [six, six, {}, {}, {}, {}],
      makeClaim({
        measure: "SIX",
        comparator: ">=",
        target: 3,
        window: { end: overOne },
      }),
    );
    expect(result.status).toBe("LOST");
    expect(result.value).toBe(2);
    expect(result.nearMissBy).toBe(1);
  });

  it(">= : a shortfall beyond max(1, 10% of target) is not a near miss", () => {
    const result = overResult(
      [six, six, {}, {}, {}, {}],
      makeClaim({
        measure: "SIX",
        comparator: ">=",
        target: 5,
        window: { end: overOne },
      }),
    );
    expect(result.status).toBe("LOST");
    expect(result.nearMissBy).toBeUndefined();
  });

  it("applies the 10% rule to bigger targets (36 vs 40 is close, 36 vs 41 is not)", () => {
    const allSixes = [six, six, six, six, six, six];
    const total = (target: number) =>
      overResult(
        allSixes,
        makeClaim({
          measure: "RUNS_TOTAL",
          comparator: ">=",
          target,
          window: { end: overOne },
        }),
      );
    expect(total(40).nearMissBy).toBe(4);
    expect(total(41).nearMissBy).toBeUndefined();
  });

  it("> : the shortfall is target + 1 - value, never 0", () => {
    // "More than 2 sixes" with exactly 2: one six short, not zero.
    const result = overResult(
      [six, six, {}, {}, {}, {}],
      makeClaim({
        measure: "SIX",
        comparator: ">",
        target: 2,
        window: { end: overOne },
      }),
    );
    expect(result.status).toBe("LOST");
    expect(result.nearMissBy).toBe(1);
  });

  it("== : a closed window that missed by one is a near miss", () => {
    const result = overResult(
      [six, six, {}, {}, {}, {}],
      makeClaim({
        measure: "SIX",
        comparator: "==",
        target: 3,
        window: { end: overOne },
      }),
    );
    expect(result.status).toBe("LOST");
    expect(result.windowClosed).toBe(true);
    expect(result.nearMissBy).toBe(1);
  });

  it("== : an early loss on a \"no X\" call is never a near miss", () => {
    // "No boundary this over": the four on ball 2 ends it early, window open.
    const result = overResult(
      [{}, four, {}, {}, {}, {}],
      makeClaim({
        measure: "BOUNDARY",
        comparator: "==",
        target: 0,
        window: { end: overOne },
      }),
    );
    expect(result.status).toBe("LOST");
    expect(result.windowClosed).toBe(false);
    expect(result.nearMissBy).toBeUndefined();
  });

  it("== : losing on the final ball of the window is a near miss", () => {
    const result = overResult(
      [{}, {}, {}, {}, {}, four],
      makeClaim({
        measure: "BOUNDARY",
        comparator: "==",
        target: 0,
        window: { end: overOne },
      }),
    );
    expect(result.status).toBe("LOST");
    expect(result.windowClosed).toBe(true);
    expect(result.nearMissBy).toBe(1);
  });

  it("<= and < never report a near miss", () => {
    // Early loss: two boundaries against "at most 1".
    const early = overResult(
      [four, four, {}, {}, {}, {}],
      makeClaim({
        measure: "BOUNDARY",
        comparator: "<=",
        target: 1,
        window: { end: overOne },
      }),
    );
    expect(early.status).toBe("LOST");
    expect(early.nearMissBy).toBeUndefined();

    // Closed loss: the boundary lands on the last ball against "fewer than 1".
    const closed = overResult(
      [{}, {}, {}, {}, {}, four],
      makeClaim({
        measure: "BOUNDARY",
        comparator: "<",
        target: 1,
        window: { end: overOne },
      }),
    );
    expect(closed.status).toBe("LOST");
    expect(closed.windowClosed).toBe(true);
    expect(closed.nearMissBy).toBeUndefined();
  });

  it("a won call never carries a near miss", () => {
    const result = overResult(
      [six, six, six, {}, {}, {}],
      makeClaim({
        measure: "SIX",
        comparator: ">=",
        target: 3,
        window: { end: overOne },
      }),
    );
    expect(result.status).toBe("WON");
    expect(result.nearMissBy).toBeUndefined();
  });
});
