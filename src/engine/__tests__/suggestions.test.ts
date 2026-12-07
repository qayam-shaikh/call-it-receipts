import { describe, expect, it } from "vitest";
import { validateClaim } from "../schema";
import { suggestionsForState } from "../suggestions";
import { META, makeState } from "./fixtures";

function expectAllValid(state: ReturnType<typeof makeState>) {
  const suggestions = suggestionsForState(state);
  expect(suggestions).toHaveLength(3);
  for (const suggestion of suggestions) {
    const result = validateClaim(suggestion.claim, state, META);
    expect(result.ok, `${suggestion.label}: ${result.ok ? "" : result.error}`).toBe(
      true,
    );
  }
  return suggestions;
}

describe("§11.5 quick-call suggestions", () => {
  it("returns exactly 3 deterministic, valid chips", () => {
    const state = makeState();
    const first = expectAllValid(state);
    const second = expectAllValid(state);

    expect(first).toEqual(second);
    expect(first.map((suggestion) => suggestion.label)).toEqual([
      "No wicket this over",
      "Six in the next over",
      "V Kohli reaches 50",
    ]);
    expect(new Set(first.map((suggestion) => suggestion.label)).size).toBe(3);
  });

  it("uses the match-winner call in innings 2 when no milestone is near", () => {
    const state = makeState({
      batterRuns: { "V Kohli": 10, "HH Pandya": 20 },
    });
    const suggestions = expectAllValid(state);

    expect(suggestions[2].label).toBe("India win the match");
    expect(suggestions[2].claim).toMatchObject({
      measure: "MATCH_RESULT",
      comparator: "==",
      target: "India",
      window: { end: { type: "MATCH_END" } },
    });
  });

  it("uses the projected innings total in innings 1", () => {
    const state = makeState({
      innings: 1,
      over: 10,
      legalBallsInOver: 0,
      score: 80,
      wickets: 2,
      battingTeam: "Pakistan",
      bowlingTeam: "India",
      striker: "Babar Azam",
      nonStriker: "Mohammad Rizwan",
      bowler: "B Kumar",
      target: undefined,
      legalBallsLeftInnings: 66,
      batterRuns: { "Babar Azam": 10, "Mohammad Rizwan": 5 },
    });
    const suggestions = expectAllValid(state);

    expect(suggestions[2].label).toBe("Pakistan finish with 170+");
    expect(suggestions[2].claim).toMatchObject({
      measure: "RUNS_TOTAL",
      filters: { battingTeam: "Pakistan" },
      comparator: ">=",
      target: 170,
      window: { end: { type: "INNINGS_END" } },
      countFrom: "INNINGS_START",
    });
  });

  it("switches to a short no-boundary window late in an over", () => {
    const state = makeState({
      over: 20,
      legalBallsInOver: 4,
      legalBallsLeftInnings: 2,
    });
    const suggestions = expectAllValid(state);

    expect(suggestions[0].label).toBe("No wicket this over");
    expect(suggestions[1].label).toBe("No boundary this over");
    expect(suggestions[1].claim.window.end).toEqual({
      type: "OVER_END",
      innings: 2,
      over: 20,
    });
  });

  it("targets the next over for the six chip", () => {
    const state = makeState();
    const suggestions = expectAllValid(state);

    expect(suggestions[1].claim).toMatchObject({
      measure: "SIX",
      comparator: ">=",
      target: 1,
      window: {
        end: { type: "OVER_END", innings: 2, over: 15 },
        fromOver: 15,
      },
    });
  });

  it("falls back to a 3-ball wicket call when the over has no balls left", () => {
    const state = makeState({
      legalBallsInOver: 6,
      legalBallsLeftInnings: 33,
    });
    const suggestions = expectAllValid(state);

    expect(suggestions[0].label).toBe("Wicket in the next 3 balls");
    expect(suggestions[0].claim.window.end).toEqual({
      type: "BALLS",
      n: 3,
    });
  });

  it("returns no chips once the match is over", () => {
    expect(
      suggestionsForState(makeState({ legalBallsLeftInnings: 0 })),
    ).toEqual([]);
  });
});
