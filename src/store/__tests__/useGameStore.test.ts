import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Call } from "../../engine/types";
import { useGameStore } from "../useGameStore";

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
