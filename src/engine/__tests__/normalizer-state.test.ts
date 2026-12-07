import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { deriveState } from "../replay";
import type { BallEvent, MatchMeta } from "../types";
import { META, buildEvents, dots } from "./fixtures";

interface RawDelivery {
  runs: { total: number };
  wickets?: { kind: string }[];
}

interface RawInnings {
  team: string;
  overs: { deliveries: RawDelivery[] }[];
}

interface RawMatch {
  innings: RawInnings[];
}

interface NormalizedMatch {
  meta: MatchMeta;
  events: BallEvent[];
}

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(resolve(process.cwd(), path), "utf8")) as T;
}

function isRetired(kind: string): boolean {
  const lower = kind.toLowerCase();
  return lower === "retired hurt" || lower === "retired not out";
}

describe("§15 normalizer", () => {
  it("25. per-innings totals and wickets match Cricsheet, with clean markers", () => {
    const normalized = readJson<NormalizedMatch>("data/match.json");
    const raw = readJson<RawMatch>("data/raw/1298150.json");

    expect(normalized.events).toHaveLength(251);
    expect(normalized.meta.target).toBe(160);

    const rawTotals = raw.innings.map((innings) => {
      let runs = 0;
      let wickets = 0;
      for (const over of innings.overs) {
        for (const delivery of over.deliveries) {
          runs += delivery.runs.total;
          for (const wicket of delivery.wickets ?? []) {
            if (!isRetired(wicket.kind)) wickets += 1;
          }
        }
      }
      return { team: innings.team, runs, wickets };
    });

    for (const [index, rawInnings] of rawTotals.entries()) {
      const inningsNo = (index + 1) as 1 | 2;
      const events = normalized.events.filter(
        (event) => event.innings === inningsNo,
      );

      const sumRuns = events.reduce((total, event) => total + event.runsTotal, 0);
      const wickets = events.filter((event) => event.wicket !== null).length;
      const last = events[events.length - 1];

      expect(sumRuns).toBe(rawInnings.runs);
      expect(last.scoreAfter).toBe(rawInnings.runs);
      expect(wickets).toBe(rawInnings.wickets);
      expect(last.wicketsAfter).toBe(rawInnings.wickets);
      expect(events.filter((event) => event.isLastOfInnings)).toHaveLength(1);
      expect(last.isLastOfInnings).toBe(true);
      expect(
        events.every(
          (event) =>
            event.legalBallsInOverAfter >= 0 &&
            event.legalBallsInOverAfter <= 6,
        ),
      ).toBe(true);
      expect(events.filter((event) => event.legal)).toHaveLength(120);
    }

    expect(normalized.meta.winner).toBe("India");
    expect(normalized.meta.target).toBe(rawTotals[0].runs + 1);
  });
});

describe("§15 state derivation", () => {
  it("26. deriveState ignores outcome fields at and after the cursor", () => {
    const events = buildEvents([
      {
        innings: 1,
        battingTeam: "Pakistan",
        bowlingTeam: "India",
        overs: [
          dots(6),
          [{ runsBat: 4 }, {}, {}, {}, {}, {}],
        ],
      },
      {
        innings: 2,
        battingTeam: "India",
        bowlingTeam: "Pakistan",
        overs: [
          [
            { runsBat: 1 },
            { runsBat: 1 },
            { runsBat: 1 },
            { runsBat: 1 },
            { runsBat: 1 },
            { runsBat: 1 },
          ],
          [{ runsBat: 6 }, {}, {}, {}, {}, {}],
        ],
      },
    ]);
    const cursor = 18;

    const before = deriveState(events, cursor, META);

    expect(before.innings).toBe(2);
    expect(before.over).toBe(2);
    expect(before.legalBallsInOver).toBe(0);
    expect(before.score).toBe(6);
    expect(before.wickets).toBe(0);
    expect(before.legalBallsLeftInnings).toBe(114);
    expect(before.target).toBe(160);
    expect(before.striker).toBe("V Kohli");
    expect(before.nonStriker).toBe("HH Pandya");
    expect(before.bowler).toBe("Haris Rauf");
    expect(before.batterRuns).toEqual({ "V Kohli": 6, "HH Pandya": 0 });
    expect(before.last12.map((ball) => ball.label)).toEqual([
      "4",
      "0",
      "0",
      "0",
      "0",
      "0",
      "1",
      "1",
      "1",
      "1",
      "1",
      "1",
    ]);

    const mutated = events.map((event) => ({ ...event }));
    for (let index = cursor; index < mutated.length; index += 1) {
      const event = mutated[index];
      event.runsBat = 6;
      event.runsExtras = 0;
      event.runsTotal = 6;
      event.extrasType = null;
      event.isBoundary = true;
      event.isFour = false;
      event.isSix = true;
      event.isDot = false;
      event.wicket = {
        playerOut: "V Kohli",
        kind: "bowled",
        creditedToBowler: true,
        fielders: [],
      };
      event.scoreAfter = 999;
      event.wicketsAfter = 9;
    }

    expect(deriveState(mutated, cursor, META)).toEqual(before);
  });
});
