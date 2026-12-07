"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import matchData from "../../data/match.json";
import {
  cursorForStart,
  delayBeforeNext,
  NEXT_OVER_INTERVAL_MS,
  nextOverCursor,
} from "../engine/replay";
import { deriveState } from "../engine/replay";
import { estimateChance, boldnessForChance } from "../engine/chance";
import { validateClaim } from "../engine/schema";
import { suggestionsForState, type Suggestion } from "../engine/suggestions";
import { iqTitle } from "../engine/scoring";
import type { BallEvent, MatchMeta, MatchState } from "../engine/types";
import type { Claim } from "../engine/types";
import type { ParseFailureReason, ParseResponse } from "../ai/types";
import { useGameStore } from "../store/useGameStore";
import { useStoreReady } from "../store/useStoreReady";
import ReceiptModal from "./ReceiptModal";
import Dialog from "./Dialog";
import ProgressDots from "./ProgressDots";
import { resolvedAnnouncement } from "../lib/receipt";

const match = matchData as unknown as {
  meta: MatchMeta;
  events: BallEvent[];
};
const events = match.events;
const meta = match.meta;

interface ConfirmCall {
  rawText: string;
  claim: Claim;
  interpretation: string;
  confidence?: number;
  assumptions?: string[];
  /** Shown inside the sheet when "Lock it" is refused. */
  error?: string;
}

interface RejectCall {
  reason: ParseFailureReason;
  message: string;
  suggestions: string[];
  /** Deterministic quick calls: tapping one skips the AI and opens the confirm sheet. */
  chips?: Suggestion[];
}

const MATCH_MOVED_ON =
  "The match moved on - tap Edit and call it again.";

/** Reasons where the AI could not help, so quick-call chips replace AI suggestions. */
function aiUnavailable(reason: ParseFailureReason): boolean {
  return reason === "AI_DOWN" || reason === "RATE_LIMITED";
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  onresult: (event: {
    results: ArrayLike<ArrayLike<{ transcript: string }>>;
  }) => void;
  onerror: () => void;
}

function ballClass(event: BallEvent): string {
  if (event.wicket) return "border-loss bg-loss/15 text-loss";
  if (event.extrasType === "wides" || event.extrasType === "noballs") {
    return "border-pending text-pending";
  }
  if (event.isSix) return "border-six bg-six text-ink";
  if (event.isFour) return "border-four bg-four/20 text-four";
  if (event.runsTotal === 0) return "border-line text-muted";
  return "border-line bg-surface-2 text-text";
}

function scoreText(state: MatchState): string {
  const over = `${state.over}.${state.legalBallsInOver}`;
  return `${state.battingTeam} ${state.score}/${state.wickets} (${over})`;
}

export default function LiveScreen() {
  const {
    cursor,
    playing,
    speed,
    huddleMode,
    calls,
    profile,
    setPlaying,
    setSpeed,
    setHuddleMode,
    lockCall,
    tick,
    initReplay,
    replayInitialized,
  } = useGameStore();
  const storeReady = useStoreReady();
  const [confirm, setConfirm] = useState<ConfirmCall | null>(null);
  const [reject, setReject] = useState<RejectCall | null>(null);
  const [text, setText] = useState("");
  const [parsing, setParsing] = useState(false);
  const [micSupported, setMicSupported] = useState(false);
  const [receiptCallId, setReceiptCallId] = useState<string | null>(null);
  // Spoken by the aria-live region when a call resolves (DESIGN 11.7).
  const [announcement, setAnnouncement] = useState("");
  // Cursor the "Next over" fast-forward is heading to, or null when not running.
  const [fastTarget, setFastTarget] = useState<number | null>(null);
  const huddleWasPlaying = useRef(false);
  const fastResume = useRef(false);
  const seenResolved = useRef(new Set<string>());
  const receiptReady = useRef(false);

  // Runs once per page load (the store ignores later calls), so coming back
  // from the Receipts tab keeps the replay position and pending calls.
  useEffect(() => {
    // A store write before hydration would overwrite the saved receipts.
    if (!storeReady) return;
    const params = new URLSearchParams(window.location.search);
    const start = params.get("start") ?? "2.12";
    const [inningsText, overText] = start.split(".");
    const innings = inningsText === "1" ? 1 : 2;
    const over = Math.max(1, Math.min(20, Number.parseInt(overText ?? "12", 10)));
    const startCursor = cursorForStart(events, innings, over);
    initReplay(startCursor, startCursor < events.length);
  }, [initReplay, storeReady]);

  useEffect(() => {
    const speechWindow = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    setMicSupported(
      typeof speechWindow.SpeechRecognition === "function" ||
        typeof speechWindow.webkitSpeechRecognition === "function",
    );
  }, []);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      receiptReady.current = true;
      for (const call of useGameStore.getState().calls) {
        if (call.eval.status !== "PENDING") seenResolved.current.add(call.id);
      }
    }, 750);
    return () => window.clearTimeout(timeout);
  }, []);

  useEffect(() => {
    if (!receiptReady.current) return;
    const resolved = calls.find(
        (call) =>
          call.eval.status !== "PENDING" &&
          call.iqDelta !== undefined &&
          !seenResolved.current.has(call.id),
    );
    if (resolved) {
        seenResolved.current.add(resolved.id);
        setReceiptCallId(resolved.id);
        setAnnouncement(resolvedAnnouncement(resolved.eval));
    }
  }, [calls]);

  useEffect(() => {
    if (!playing || confirm || fastTarget !== null) return;
    if (cursor >= events.length) {
      setPlaying(false);
      return;
    }
    const timeout = window.setTimeout(() => {
      const next = cursor + 1;
      tick(next, events, meta);
      if (next >= events.length) setPlaying(false);
    }, delayBeforeNext(events, cursor, speed));
    return () => window.clearTimeout(timeout);
  }, [confirm, cursor, fastTarget, playing, setPlaying, speed, tick]);

  // "Next over": step one delivery at a time at a fixed fast interval, through
  // tick(), so pending calls resolve and receipts print along the way.
  useEffect(() => {
    if (fastTarget === null || confirm) return;
    if (cursor >= fastTarget || cursor >= events.length) {
      setFastTarget(null);
      setPlaying(fastResume.current && cursor < events.length);
      return;
    }
    const timeout = window.setTimeout(() => {
      tick(cursor + 1, events, meta);
    }, NEXT_OVER_INTERVAL_MS);
    return () => window.clearTimeout(timeout);
  }, [confirm, cursor, fastTarget, setPlaying, tick]);

  const state = useMemo(() => deriveState(events, cursor, meta), [cursor]);
  const suggestions = useMemo(() => suggestionsForState(state), [state]);
  const last12 = events
    .slice(Math.max(0, cursor - 12), cursor)
    .map((event) => event);
  const needed =
    state.innings === 2 && meta.target
      ? Math.max(0, meta.target - state.score)
      : null;

  // Huddle mode: pause the replay while the fan composes a call, then resume
  // only if it was playing before. Only a pause from the playing state is
  // recorded, so a second pause (input focus, then send) cannot erase it.
  function pauseForHuddle() {
    if (!huddleMode) return;
    if (playing) huddleWasPlaying.current = true;
    setPlaying(false);
  }

  function resumeAfterHuddle() {
    const shouldResume = huddleMode && huddleWasPlaying.current;
    huddleWasPlaying.current = false;
    if (shouldResume) setPlaying(true);
  }

  function openConfirm(suggestion: Suggestion) {
    pauseForHuddle();
    setConfirm({
      rawText: suggestion.label,
      claim: suggestion.claim,
      interpretation: suggestion.label,
    });
  }

  function closeConfirm() {
    if (confirm) setText(confirm.rawText);
    setConfirm(null);
    resumeAfterHuddle();
  }

  function lockConfirmed() {
    if (!confirm) return;
    const validation = validateClaim(confirm.claim, state, meta);
    if (!validation.ok) {
      // Never fail silently: the state moved since the call was read.
      setConfirm({ ...confirm, error: MATCH_MOVED_ON });
      return;
    }
    lockCall(
      confirm.rawText,
      validation.claim,
      confirm.interpretation,
      state,
      meta,
      events,
    );
    setConfirm(null);
    setText("");
    resumeAfterHuddle();
  }

  async function sendText(value = text) {
    const trimmed = value.trim();
    if (trimmed.length < 3) return;
    pauseForHuddle();
    setParsing(true);
    setReject(null);
    try {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 8_000);
      const response = await fetch("/api/parse-claim", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: trimmed, state }),
        signal: controller.signal,
      });
      window.clearTimeout(timeout);
      const parsed = (await response.json()) as ParseResponse;
      if (parsed.ok) {
        setConfirm({
          rawText: trimmed,
          claim: parsed.claim,
          interpretation: parsed.interpretation,
          confidence: parsed.confidence,
          assumptions: parsed.assumptions,
        });
      } else {
        setReject({
          reason: parsed.reason,
          message: parsed.message,
          suggestions: aiUnavailable(parsed.reason) ? [] : parsed.suggestions,
          chips: aiUnavailable(parsed.reason)
            ? suggestions.slice(0, 3)
            : undefined,
        });
      }
    } catch {
      setReject({
        reason: "AI_DOWN",
        message: "The call reader is unavailable. Tap a quick call instead.",
        suggestions: [],
        chips: suggestions.slice(0, 3),
      });
    } finally {
      setParsing(false);
    }
  }

  function startMic() {
    const speechWindow = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const Recognition =
      speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
    if (!Recognition) return;
    const recognition = new Recognition();
    recognition.lang = "en-IN";
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript?.trim();
      if (transcript) {
        setText(transcript);
        void sendText(transcript);
      }
    };
    recognition.onerror = () => undefined;
    recognition.start();
  }

  function closeReject() {
    setReject(null);
    resumeAfterHuddle();
  }

  function jumpNextOver() {
    if (fastTarget !== null || cursor >= events.length) return;
    fastResume.current = playing;
    setPlaying(false);
    setFastTarget(nextOverCursor(events, cursor));
  }

  // Until the saved state is loaded and the replay has its start position, show
  // a neutral shell: no flash of innings 1, no server/client mismatch.
  if (!storeReady || !replayInitialized) {
    return (
      <main id="main-content" className="mx-auto min-h-dvh w-full max-w-[460px] px-4 pt-5">
        <p className="font-display text-2xl font-extrabold">CALL-IT</p>
        <p className="mt-6 font-mono text-xs text-muted" role="status">
          Loading the replay…
        </p>
      </main>
    );
  }

  return (
    <main id="main-content" className="mx-auto min-h-dvh w-full max-w-[460px] px-4 pb-28 pt-5">
      <header className="flex items-center justify-between" aria-label="Top bar">
        <span className="font-display text-2xl font-extrabold tracking-tight">
          CALL-IT
        </span>
        <div className="flex items-center gap-2">
          <span className="rounded-full border border-accent/40 bg-accent px-3 py-1.5 font-mono text-xs font-bold text-ink">
            IQ {profile.callIQ}
          </span>
          <span className="rounded-full border border-line bg-surface px-3 py-1.5 font-mono text-xs">
            {profile.streak > 0 ? `🔥 ${profile.streak}` : "0"}
          </span>
        </div>
      </header>

      <section className="mt-5 rounded-app border border-line bg-surface p-4 shadow-app">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-accent">
              Replay · feels live
            </p>
            <p className="mt-1 font-display text-3xl font-bold">{scoreText(state)}</p>
          </div>
          <span className="mt-1 h-2 w-2 rounded-full bg-accent shadow-[0_0_12px_rgba(255,210,63,.8)]" />
        </div>
        {needed !== null ? (
          <p className="mt-2 text-sm text-muted">
            Need {needed} from {state.legalBallsLeftInnings}
          </p>
        ) : (
          <p className="mt-2 text-sm text-muted">{meta.resultText}</p>
        )}
        <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
          <div>
            <span className="text-muted">Striker </span>
            <strong>{state.striker}</strong>
            {state.batterRuns[state.striker] !== undefined
              ? ` ${state.batterRuns[state.striker]}`
              : ""}
          </div>
          <div>
            <span className="text-muted">Bowler </span>
            <strong>{state.bowler}</strong>
          </div>
        </div>
      </section>

      <section className="mt-4" aria-label="Recent deliveries">
        <div className="flex gap-2 overflow-hidden">
          {last12.length === 0 ? (
            <span className="text-sm text-muted">Waiting for the replay</span>
          ) : (
            last12.map((event) => (
              <span
                key={event.idx}
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border font-mono text-xs ${ballClass(event)}`}
              >
                {event.wicket
                  ? "W"
                  : event.extrasType === "wides"
                    ? "wd"
                    : event.extrasType === "noballs"
                      ? "nb"
                      : String(event.runsTotal)}
              </span>
            ))
          )}
        </div>
      </section>

      <section className="mt-4 flex items-center gap-2" aria-label="Playback controls">
        <button
          type="button"
          onClick={() => setPlaying(!playing)}
          disabled={fastTarget !== null}
          className="flex h-11 min-w-11 items-center justify-center rounded-app-sm border border-line bg-surface px-4 disabled:opacity-50"
          aria-label={playing ? "Pause replay" : "Play replay"}
        >
          {playing ? "Ⅱ" : "▶"}
        </button>
        <div className="flex rounded-app-sm border border-line bg-surface p-1">
          {([1, 2, 4] as const).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setSpeed(value)}
              className={`h-9 min-w-11 rounded-lg px-2 font-mono text-xs ${
                speed === value ? "bg-accent text-ink" : "text-muted"
              }`}
            >
              {value}×
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={jumpNextOver}
          disabled={fastTarget !== null || cursor >= events.length}
          className="ml-auto h-11 rounded-app-sm border border-line bg-surface px-3 text-sm disabled:opacity-50"
        >
          Next over
        </button>
      </section>

      <section className="mt-5" aria-labelledby="calls-heading">
        <div className="mb-2 flex items-center justify-between">
          <h2 id="calls-heading" className="font-display text-lg font-bold">
            Calls
          </h2>
          <label className="flex items-center gap-2 text-xs text-muted">
            <input
              type="checkbox"
              checked={huddleMode}
              onChange={(event) => setHuddleMode(event.target.checked)}
            />
            Huddle
          </label>
        </div>
        {calls.length === 0 ? (
          <p className="rounded-app border border-dashed border-line p-4 text-sm text-muted">
            No calls locked yet.
          </p>
        ) : (
          <div className="space-y-2">
            {calls.map((call) => (
              <article
                key={call.id}
                className="rounded-app border border-line bg-surface p-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold">{call.rawText}</p>
                    <p className="mt-1 text-xs text-muted">{call.interpretation}</p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-1 font-mono text-[10px] ${
                      call.eval.status === "WON"
                        ? "bg-win/15 text-win"
                        : call.eval.status === "LOST"
                          ? "bg-loss/15 text-loss"
                          : call.eval.status === "VOID"
                            ? "text-muted"
                            : "bg-pending/15 text-pending"
                    }`}
                  >
                    {call.eval.status === "PENDING"
                      ? "PENDING"
                      : call.eval.status === "WON"
                        ? "CALLED IT"
                        : call.eval.status === "LOST"
                          ? "NOT QUITE"
                          : "VOID"}
                  </span>
                </div>
                <div className="mt-3 flex items-center justify-between text-xs text-muted">
                  <span>
                    Locked at {call.lock.over}.{call.lock.ball}
                  </span>
                  <span>
                    Value {call.eval.value}
                    {call.eval.progress.legalBallsTotal
                      ? ` · ${call.eval.progress.legalBallsUsed}/${call.eval.progress.legalBallsTotal}`
                      : ""}
                  </span>
                </div>
                <ProgressDots
                  used={call.eval.progress.legalBallsUsed}
                  total={call.eval.progress.legalBallsTotal ?? 0}
                />
                <div
                  className="mt-2 h-1.5 overflow-hidden rounded-full bg-line"
                  aria-label={`Chance at call ${Math.round(call.chance * 100)} percent`}
                >
                  <div
                    className="h-full rounded-full bg-accent"
                    style={{ width: `${Math.round(call.chance * 100)}%` }}
                  />
                </div>
                {call.eval.status !== "PENDING" && (
                  <div className="mt-2 flex items-center justify-between">
                    <p className="text-xs">
                      {call.iqDelta !== undefined
                        ? `IQ ${call.iqDelta >= 0 ? "+" : ""}${call.iqDelta}`
                        : ""}
                      {call.streakAfter !== undefined
                        ? ` · Streak ${call.streakAfter}`
                        : ""}
                    </p>
                    <button
                      type="button"
                      onClick={() => setReceiptCallId(call.id)}
                      className="h-9 rounded-full border border-line px-3 text-xs"
                    >
                      Receipt
                    </button>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-bg/95 px-4 pb-[calc(12px+env(safe-area-inset-bottom))] pt-3 backdrop-blur">
        <div className="mx-auto max-w-[460px]">
          {state.legalBallsLeftInnings > 0 && (
            <div className="mb-2 grid grid-cols-3 gap-2">
              {suggestions.slice(0, 3).map((suggestion) => (
                <button
                  key={suggestion.label}
                  type="button"
                  onClick={() => openConfirm(suggestion)}
                  className="min-h-11 rounded-full border border-line bg-surface px-2 text-xs leading-tight"
                >
                  {suggestion.label}
                </button>
              ))}
            </div>
          )}
          {state.legalBallsLeftInnings > 0 && (
            <form
              className="mb-2 flex items-center gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                void sendText();
              }}
            >
              {micSupported && (
                <button
                  type="button"
                  onClick={startMic}
                  className="h-11 w-11 shrink-0 rounded-full border border-line bg-surface"
                  aria-label="Start voice call"
                >
                  Mic
                </button>
              )}
              <input
                value={text}
                onChange={(event) => setText(event.target.value)}
                onFocus={pauseForHuddle}
                maxLength={200}
                className="h-11 min-w-0 flex-1 rounded-app-sm border border-line bg-surface px-3 outline-none focus:border-accent"
                placeholder="Call it…"
                aria-label="Free text call"
              />
              <button
                type="submit"
                disabled={parsing || text.trim().length < 3}
                className="h-11 rounded-app-sm bg-accent px-4 font-bold text-ink disabled:opacity-50"
              >
                {parsing ? "Reading…" : "Send"}
              </button>
            </form>
          )}
          <footer className="text-center font-mono text-[9px] text-muted">
            Just for fun. No money, no prizes. · Match data from Cricsheet · ODC-By 1.0
          </footer>
          <nav className="mt-2 grid grid-cols-2 text-center text-xs" aria-label="Bottom navigation">
            <span className="py-2 text-accent">Live</span>
            <Link className="py-2 text-muted" href="/receipts">Receipts</Link>
          </nav>
        </div>
      </section>

      {confirm && (
        <Dialog
          onClose={closeConfirm}
          labelledBy="confirm-title"
          className="fixed inset-0 z-40 flex items-end justify-center bg-black/70 px-4 pb-4"
        >
          <div className="w-full max-w-[460px] rounded-app border border-line bg-surface p-5 shadow-app">
            <h2 id="confirm-title" className="font-display text-xl font-bold">
              Did I get that right?
            </h2>
            <p className="mt-3 text-lg">{confirm.interpretation}</p>
            {confirm.assumptions && confirm.assumptions.length > 0 && (
              <p className="mt-3 rounded-app-sm border border-pending/40 bg-pending/10 p-3 text-sm text-pending">
                {confirm.assumptions[0]}
              </p>
            )}
            {confirm.error && (
              <p
                role="alert"
                className="mt-3 rounded-app-sm border border-loss/40 bg-loss/10 p-3 text-sm text-loss"
              >
                {confirm.error}
              </p>
            )}
            <div className="mt-4">
              {(() => {
                const chance = estimateChance(confirm.claim, state);
                return (
                  <>
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-muted">Chance at call</span>
                      <strong>{Math.round(chance * 100)}% · {boldnessForChance(chance)}</strong>
                    </div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-line">
                      <div
                        className="h-full rounded-full bg-accent"
                        style={{ width: `${Math.round(chance * 100)}%` }}
                      />
                    </div>
                  </>
                );
              })()}
            </div>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={closeConfirm}
                className="h-12 rounded-app-sm border border-line"
              >
                Edit
              </button>
              <button
                type="button"
                onClick={lockConfirmed}
                className="h-12 rounded-app-sm bg-accent font-bold text-ink"
              >
                Lock it
              </button>
            </div>
          </div>
        </Dialog>
      )}
      {reject && (
        <Dialog
          onClose={closeReject}
          labelledBy="reject-title"
          className="fixed inset-0 z-40 flex items-end justify-center bg-black/70 px-4 pb-4"
        >
          <div className="w-full max-w-[460px] rounded-app border border-line bg-surface p-5 shadow-app">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-pending">
              {reject.reason.replaceAll("_", " ")}
            </p>
            <h2 id="reject-title" className="mt-2 font-display text-xl font-bold">
              That call needs a tweak
            </h2>
            <p className="mt-3 text-sm text-muted">{reject.message}</p>
            {reject.chips && reject.chips.length > 0 && (
              <div className="mt-4 space-y-2">
                {reject.chips.map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={() => {
                      // No AI call: the chip already carries its claim.
                      setReject(null);
                      openConfirm(chip);
                    }}
                    className="min-h-11 w-full rounded-app-sm border border-line bg-surface-2 px-3 text-left text-sm"
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            )}
            {reject.suggestions.length > 0 && (
              <div className="mt-4 space-y-2">
                {reject.suggestions.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => {
                      setText(suggestion);
                      setReject(null);
                      void sendText(suggestion);
                    }}
                    className="min-h-11 w-full rounded-app-sm border border-line bg-surface-2 px-3 text-left text-sm"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={closeReject}
              className="mt-4 h-12 w-full rounded-app-sm border border-line"
            >
              Back
            </button>
          </div>
        </Dialog>
      )}
      {receiptCallId &&
        (() => {
          const receiptCall = calls.find((call) => call.id === receiptCallId);
          return receiptCall ? (
            <ReceiptModal
              call={receiptCall}
              onClose={() => setReceiptCallId(null)}
            />
          ) : null;
        })()}
      <span className="sr-only" aria-live="polite">
        {profile.callIQ} Call IQ · {iqTitle(profile.callIQ)}
      </span>
      <span className="sr-only" role="status" aria-live="polite">
        {announcement}
      </span>
    </main>
  );
}
