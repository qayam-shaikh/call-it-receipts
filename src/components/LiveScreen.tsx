"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import matchData from "../../data/match.json";
import {
  cursorForStart,
  delayBeforeNext,
  deriveState,
  NEXT_OVER_INTERVAL_MS,
  nextOverCursor,
} from "../engine/replay";
import { iqTitle } from "../engine/scoring";
import { validateClaim } from "../engine/schema";
import { suggestionsForState, type Suggestion } from "../engine/suggestions";
import type { BallEvent, MatchMeta } from "../engine/types";
import type { ParseFailureReason, ParseResponse } from "../ai/types";
import { resolvedAnnouncement } from "../lib/receipt";
import { useGameStore } from "../store/useGameStore";
import { useStoreReady } from "../store/useStoreReady";
import CallComposer from "./CallComposer";
import CallSheets, { type ConfirmCall, type RejectCall } from "./CallSheets";
import CallsList from "./CallsList";
import LiveMatchSummary from "./LiveMatchSummary";
import MoonshotConfetti from "./MoonshotConfetti";
import ReceiptModal from "./ReceiptModal";
import ReplayControls from "./ReplayControls";

const match = matchData as unknown as {
  meta: MatchMeta;
  events: BallEvent[];
};
const events = match.events;
const meta = match.meta;

const MATCH_MOVED_ON = "The match moved on - tap Edit and call it again.";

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
    resetReplayState,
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
  const [debug, setDebug] = useState(false);
  const [moonshotBurstId, setMoonshotBurstId] = useState<string | null>(null);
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
    setDebug(params.get("debug") === "1");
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
      if (resolved.eval.status === "WON" && resolved.boldness === "Moonshot") {
        setMoonshotBurstId(resolved.id);
      }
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
  const last12 = events.slice(Math.max(0, cursor - 12), cursor);
  const receiptCall = receiptCallId
    ? calls.find((call) => call.id === receiptCallId)
    : undefined;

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
      const timeout = window.setTimeout(() => controller.abort(), 25_000);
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

  function jumpToOver(over: number) {
    const targetOver = Math.max(1, Math.min(20, Math.trunc(over)));
    const target = cursorForStart(events, state.innings, targetOver);
    setFastTarget(null);
    setPlaying(false);
    // This hidden demo control deliberately clears active calls before moving
    // the replay clock; resolved receipts remain available in history.
    resetReplayState(target);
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
      <LiveMatchSummary
        profile={profile}
        state={state}
        meta={meta}
        deliveries={last12}
      />
      <ReplayControls
        playing={playing}
        speed={speed}
        fastForwarding={fastTarget !== null}
        atEnd={cursor >= events.length}
        debug={debug}
        currentOver={state.over}
        onPlayingChange={setPlaying}
        onSpeedChange={setSpeed}
        onNextOver={jumpNextOver}
        onJumpToOver={jumpToOver}
      />
      <CallsList
        calls={calls}
        huddleMode={huddleMode}
        onHuddleModeChange={setHuddleMode}
        onReceipt={setReceiptCallId}
      />
      <CallComposer
        state={state}
        suggestions={suggestions}
        text={text}
        parsing={parsing}
        micSupported={micSupported}
        onTextChange={setText}
        onTextFocus={pauseForHuddle}
        onSuggestion={openConfirm}
        onSubmit={() => void sendText()}
        onMic={startMic}
      />
      <CallSheets
        confirm={confirm}
        reject={reject}
        state={state}
        onConfirmChange={setConfirm}
        onConfirmClose={closeConfirm}
        onConfirmLock={lockConfirmed}
        onRejectClose={closeReject}
        onQuickCall={(suggestion) => {
          // No AI call: the chip already carries its claim.
          setReject(null);
          openConfirm(suggestion);
        }}
        onSuggestionRetry={(suggestion) => {
          setText(suggestion);
          setReject(null);
          void sendText(suggestion);
        }}
      />
      {receiptCall && (
        <ReceiptModal call={receiptCall} onClose={() => setReceiptCallId(null)} />
      )}
      {moonshotBurstId && <MoonshotConfetti burstId={moonshotBurstId} />}
      <span className="sr-only" aria-live="polite">
        {profile.callIQ} Call IQ · {iqTitle(profile.callIQ)}
      </span>
      <span className="sr-only" role="status" aria-live="polite">
        {announcement}
      </span>
    </main>
  );
}
