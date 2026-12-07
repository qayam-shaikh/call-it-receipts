import { beforeEach, describe, expect, it, vi } from "vitest";
import { createInitialProfile } from "../../engine/scoring";
import type { Call } from "../../engine/types";
import {
  META,
  buildEvents,
  makeClaim,
  makeState,
} from "../../engine/__tests__/fixtures";
import {
  MAX_RECEIPTS,
  capReceipts,
  persistOptions,
  useGameStore,
} from "../useGameStore";

function stubCall(id: string, status: Call["eval"]["status"]): Call {
  return {
    id,
    rawText: `call ${id}`,
    eval: { status, value: 0, windowClosed: false, progress: { legalBallsUsed: 0 } },
    tone: "hype",
    lang: "en",
  } as Call;
}

beforeEach(() => {
  // Node has no localStorage; persist warns on every write. Keep output quiet.
  vi.spyOn(console, "warn").mockImplementation(() => {});
  useGameStore.setState({
    cursor: 0,
    playing: false,
    replayInitialized: false,
    calls: [],
  });
});

describe("initReplay", () => {
  it("sets the start cursor, autoplays and drops stale pending calls once", () => {
    useGameStore.setState({
      calls: [stubCall("pending", "PENDING"), stubCall("done", "WON")],
    });

    const initialised = useGameStore.getState().initReplay(42, true);
    const state = useGameStore.getState();

    expect(initialised).toBe(true);
    expect(state.cursor).toBe(42);
    expect(state.playing).toBe(true);
    expect(state.replayInitialized).toBe(true);
    expect(state.calls.map((call) => call.id)).toEqual(["done"]);
  });

  it("does nothing on a later call, so tab navigation keeps pending calls", () => {
    useGameStore.getState().initReplay(42, true);

    // The fan locks a call and the replay moves on.
    useGameStore.setState({
      cursor: 50,
      playing: false,
      calls: [stubCall("pending", "PENDING")],
    });

    // Live screen remounts after a visit to Receipts.
    const initialised = useGameStore.getState().initReplay(42, true);
    const state = useGameStore.getState();

    expect(initialised).toBe(false);
    expect(state.cursor).toBe(50);
    expect(state.playing).toBe(false);
    expect(state.calls.map((call) => call.id)).toEqual(["pending"]);
  });

  it("does not autoplay when the match is already over", () => {
    useGameStore.getState().initReplay(240, false);
    expect(useGameStore.getState().playing).toBe(false);
  });
});

describe("receipt fields on resolution (T8)", () => {
  // Over 1 of innings 1: a wicket falls on ball 3, no six in the over.
  const events = buildEvents([
    {
      innings: 1,
      battingTeam: "Pakistan",
      bowlingTeam: "India",
      overs: [
        [
          {},
          {},
          { wicket: { playerOut: "Babar Azam", kind: "bowled" } },
          {},
          {},
          {},
        ],
      ],
    },
  ]);
  const lockState = makeState({
    innings: 1,
    over: 1,
    legalBallsInOver: 0,
    score: 0,
    wickets: 0,
    battingTeam: "Pakistan",
    bowlingTeam: "India",
    striker: "Babar Azam",
    nonStriker: "Mohammad Rizwan",
    bowler: "B Kumar",
    target: undefined,
    legalBallsLeftInnings: 120,
    batterRuns: {},
  });
  const window = { end: { type: "BALLS", n: 6 } } as const;

  it("stamps IQ after, settled ball and a running receipt number", () => {
    useGameStore.setState({ cursor: 0, calls: [], profile: createInitialProfile() });
    const store = useGameStore.getState();
    store.lockCall(
      "a wicket",
      makeClaim({ measure: "WICKET", comparator: ">=", target: 1, window }),
      "A wicket falls",
      lockState,
      META,
      events,
    );
    store.lockCall(
      "a six",
      makeClaim({ measure: "SIX", comparator: ">=", target: 1, window }),
      "A six is hit",
      lockState,
      META,
      events,
    );
    const byText = (text: string) =>
      useGameStore.getState().calls.find((call) => call.rawText === text)!;

    expect(byText("a wicket").lock.scoreText).toBe("PAK 0/0");
    expect(byText("a wicket").receiptNo).toBeUndefined();

    // Ball 3: the wicket call is called early; the six call is still open.
    useGameStore.getState().tick(3, events, META);
    const wicket = byText("a wicket");
    expect(wicket.eval.status).toBe("WON");
    expect(wicket.receiptNo).toBe(1);
    expect(wicket.settledText).toBe("1.3");
    expect(wicket.iqAfter).toBe(useGameStore.getState().profile.callIQ);
    expect(wicket.streakAfter).toBe(1);
    expect(byText("a six").receiptNo).toBeUndefined();

    // End of the over: the six call loses on its last ball.
    useGameStore.getState().tick(6, events, META);
    const six = byText("a six");
    expect(six.eval.status).toBe("LOST");
    expect(six.receiptNo).toBe(2);
    expect(six.settledText).toBe("1.6");
    expect(six.streakAfter).toBe(0);
    expect(six.iqAfter).toBe(useGameStore.getState().profile.callIQ);
    // The first receipt keeps its own snapshot.
    expect(byText("a wicket").iqAfter).not.toBe(six.iqAfter);
  });

  it("does not renumber a receipt that was already scored", () => {
    useGameStore.setState({ cursor: 0, calls: [], profile: createInitialProfile() });
    useGameStore.getState().lockCall(
      "a wicket",
      makeClaim({ measure: "WICKET", comparator: ">=", target: 1, window }),
      "A wicket falls",
      lockState,
      META,
      events,
    );
    useGameStore.getState().tick(3, events, META);
    useGameStore.getState().tick(6, events, META);
    const [call] = useGameStore.getState().calls;
    expect(call.receiptNo).toBe(1);
    expect(useGameStore.getState().profile.won).toBe(1);
  });
});

describe("capReceipts (T9)", () => {
  // Newest first, like the store: ids "r0" (newest) .. "r(n-1)" (oldest).
  const resolved = (count: number) =>
    Array.from({ length: count }, (_, index) => stubCall(`r${index}`, "WON"));

  it("keeps the newest N resolved receipts and drops the oldest", () => {
    const kept = capReceipts(resolved(5), 3);
    expect(kept.map((call) => call.id)).toEqual(["r0", "r1", "r2"]);
  });

  it("never drops a pending call and does not count it toward the cap", () => {
    const calls = [
      stubCall("p1", "PENDING"),
      ...resolved(3),
      stubCall("p2", "PENDING"),
    ];
    const kept = capReceipts(calls, 2);
    expect(kept.map((call) => call.id)).toEqual(["p1", "r0", "r1", "p2"]);
  });

  it("returns everything under the cap, in order", () => {
    const calls = resolved(4);
    expect(capReceipts(calls, 10)).toEqual(calls);
  });

  it("defaults to 200 receipts", () => {
    expect(MAX_RECEIPTS).toBe(200);
    expect(capReceipts(resolved(250))).toHaveLength(200);
  });
});

describe("persistence options (T9)", () => {
  it("saves at most 200 resolved receipts and no pending calls", () => {
    const state = {
      ...useGameStore.getState(),
      calls: [
        stubCall("pending", "PENDING"),
        ...Array.from({ length: 230 }, (_, index) =>
          stubCall(`r${index}`, index % 2 ? "LOST" : "WON"),
        ),
      ],
    };

    const saved = persistOptions.partialize!(state);

    expect(saved.calls).toHaveLength(MAX_RECEIPTS);
    expect(saved.calls[0].id).toBe("r0");
    expect(saved.calls.some((call) => call.eval.status === "PENDING")).toBe(false);
  });

  it("has a migrate stub that passes a v1 snapshot through unchanged", async () => {
    const snapshot = {
      profile: createInitialProfile(),
      calls: [],
      huddleMode: true,
      speed: 1,
    };

    expect(persistOptions.version).toBe(1);
    expect(await persistOptions.migrate!(snapshot, 1)).toBe(snapshot);
  });
});
