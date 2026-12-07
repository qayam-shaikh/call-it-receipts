import { create } from "zustand";
import { persist, type PersistOptions } from "zustand/middleware";
import { evaluate } from "../engine/evaluate";
import { estimateChance, boldnessForChance } from "../engine/chance";
import { applyResult, createInitialProfile } from "../engine/scoring";
import { lockScoreLabel, settledLabel } from "../lib/receipt";
import type {
  Call,
  Claim,
  MatchMeta,
  MatchState,
  Profile,
  Settings,
} from "../engine/types";

/** DESIGN §13: keep at most this many resolved receipts. */
export const MAX_RECEIPTS = 200;

/**
 * `calls` is newest first. Keeps every pending call and the newest `max`
 * resolved ones, in their original order.
 */
export function capReceipts(
  calls: readonly Call[],
  max: number = MAX_RECEIPTS,
): Call[] {
  let resolvedKept = 0;
  return calls.filter((call) => {
    if (call.eval.status === "PENDING") return true;
    resolvedKept += 1;
    return resolvedKept <= max;
  });
}

/** The slice of the store that is saved to localStorage. */
type PersistedSlice = Pick<
  GameState,
  "profile" | "calls" | "huddleMode" | "speed"
>;

interface GameState {
  cursor: number;
  playing: boolean;
  speed: Settings["speed"];
  huddleMode: boolean;
  calls: Call[];
  profile: Profile;
  setCursor: (cursor: number) => void;
  setPlaying: (playing: boolean) => void;
  setSpeed: (speed: Settings["speed"]) => void;
  setHuddleMode: (enabled: boolean) => void;
  lockCall: (
    rawText: string,
    claim: Claim,
    interpretation: string,
    state: MatchState,
    meta: MatchMeta,
    events: readonly import("../engine/types").BallEvent[],
  ) => void;
  tick: (cursor: number, events: readonly import("../engine/types").BallEvent[], meta: MatchMeta) => void;
  resetReplayState: (cursor: number) => void;
  /**
   * First-time replay setup for this page load. Later calls (for example when
   * the Live screen remounts after visiting Receipts) do nothing, so pending
   * calls and the replay position survive tab navigation. Returns whether it
   * initialised.
   */
  initReplay: (cursor: number, autoplay: boolean) => boolean;
  /** Not persisted: false again on every full page load. */
  replayInitialized: boolean;
  updateCallCaption: (
    id: string,
    caption: string,
    source: "ai" | "fallback",
  ) => void;
  updateCallPresentation: (
    id: string,
    tone: Call["tone"],
    lang: Call["lang"],
  ) => void;
}

/** Exported so tests can reach it: Node has no localStorage, so `persist` is inert there. */
export const persistOptions: PersistOptions<GameState, PersistedSlice> = {
  name: "cir:v1",
  version: 1,
  // Hydrate after mount (see `hydrateStore`), so the first client render matches
  // the prerendered HTML instead of showing saved receipts too early.
  skipHydration: true,
  partialize: (state) => ({
    profile: state.profile,
    calls: capReceipts(
      state.calls.filter((call) => call.eval.status !== "PENDING"),
    ),
    huddleMode: state.huddleMode,
    speed: state.speed,
  }),
  // v1 is the first saved shape, so nothing to upgrade yet. When the shape
  // changes: bump `version` and transform `persisted` by `version` here.
  migrate: (persisted, version) => {
    void version;
    return persisted as PersistedSlice;
  },
};

export const useGameStore = create<GameState>()(
  persist(
    (set, get) => ({
      cursor: 0,
      playing: false,
      speed: 1,
      huddleMode: true,
      calls: [],
      profile: createInitialProfile(),

      setCursor: (cursor) => set({ cursor }),
      setPlaying: (playing) => set({ playing }),
      setSpeed: (speed) => set({ speed }),
      setHuddleMode: (huddleMode) => set({ huddleMode }),

      lockCall: (rawText, claim, interpretation, state, meta, events) => {
        const current = get();
        const call: Call = {
          id: `${Date.now()}-${current.calls.length + 1}`,
          rawText,
          claim,
          interpretation,
          lock: {
            cursor: current.cursor,
            innings: state.innings,
            over: state.over,
            ball: state.legalBallsInOver,
            scoreText: lockScoreLabel(
              state.battingTeam,
              state.score,
              state.wickets,
            ),
          },
          chance: estimateChance(claim, state),
          boldness: boldnessForChance(estimateChance(claim, state)),
          eval: evaluate(claim, events, current.cursor, current.cursor, meta),
          tone: "hype",
          lang: "en",
          createdAt: new Date().toISOString(),
        };
        set({ calls: [call, ...current.calls] });
      },

      tick: (cursor, events, meta) => {
        const current = get();
        let profile = current.profile;
        const calls = capReceipts(current.calls.map((call) => {
          if (call.eval.status !== "PENDING") return call;
          const evalState = evaluate(
            call.claim,
            events,
            call.lock.cursor,
            cursor,
            meta,
          );
          if (evalState.status === "PENDING") {
            return { ...call, eval: evalState };
          }
          if (call.iqDelta !== undefined) return { ...call, eval: evalState };

          const resolved = applyResult(profile, evalState.status, call.chance);
          profile = resolved.profile;
          const settledEvent =
            evalState.resolvedAtIdx !== undefined
              ? events[evalState.resolvedAtIdx]
              : undefined;
          return {
            ...call,
            eval: evalState,
            iqDelta: resolved.iqDelta,
            iqAfter: resolved.profile.callIQ,
            streakAfter: resolved.streakAfter,
            settledText: settledEvent ? settledLabel(settledEvent) : undefined,
            // Resolved total so far: keeps counting up even after old receipts are trimmed.
            receiptNo: profile.won + profile.lost + profile.void,
          };
        }));
        set({ cursor, calls, profile });
      },

      resetReplayState: (cursor) =>
        set((state) => ({
          cursor,
          playing: false,
          calls: state.calls.filter((call) => call.eval.status !== "PENDING"),
        })),

      replayInitialized: false,

      initReplay: (cursor, autoplay) => {
        if (get().replayInitialized) return false;
        set((state) => ({
          cursor,
          playing: autoplay,
          replayInitialized: true,
          calls: state.calls.filter((call) => call.eval.status !== "PENDING"),
        }));
        return true;
      },

      updateCallCaption: (id, caption, source) =>
        set((state) => ({
          calls: state.calls.map((call) =>
            call.id === id ? { ...call, caption, captionSource: source } : call,
          ),
        })),

      updateCallPresentation: (id, tone, lang) =>
        set((state) => ({
          calls: state.calls.map((call) =>
            call.id === id ? { ...call, tone, lang } : call,
          ),
        })),
    }),
    persistOptions,
  ),
);

let hydration: Promise<void> | null = null;

/**
 * Loads the saved profile and receipts from localStorage, once per page load.
 * Later calls (the Live screen remounting after the Receipts tab) share the
 * same promise: rehydrating again would overwrite pending calls with the saved
 * list. Resolves immediately where there is no storage (Node, private mode).
 */
export function hydrateStore(): Promise<void> {
  if (!hydration) {
    const persistApi = useGameStore.persist;
    hydration = persistApi
      ? Promise.resolve(persistApi.rehydrate()).then(() => undefined)
      : Promise.resolve();
  }
  return hydration;
}
