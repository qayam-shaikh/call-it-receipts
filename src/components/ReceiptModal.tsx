"use client";

import { useEffect, useRef, useState } from "react";
import type { Call } from "../engine/types";
import { useGameStore } from "../store/useGameStore";
import { fallbackCaption } from "../ai/fallbackCaptions";
import { shareReceiptPng } from "../lib/share";

interface Props {
  call: Call;
  onClose: () => void;
}

export default function ReceiptModal({ call, onClose }: Props) {
  const receiptRef = useRef<HTMLDivElement>(null);
  const [action, setAction] = useState("");
  const { updateCallCaption, updateCallPresentation } = useGameStore();
  const [writing, setWriting] = useState(false);
  // Only the newest caption request may update the receipt.
  const latestRequest = useRef(0);
  const askedOnOpen = useRef(false);

  const caption = call.caption ?? fallbackCaption(call, call.tone, call.lang);

  async function writeCaption(tone: Call["tone"], lang: Call["lang"]) {
    const requestId = ++latestRequest.current;
    setWriting(true);
    setAction("Writing caption…");
    let next: { caption: string; source: "ai" | "fallback" };
    try {
      const response = await fetch("/api/caption", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          verdict: call.eval.status,
          callText: call.rawText,
          interpretation: call.interpretation,
          chance: call.chance,
          boldness: call.boldness,
          earlyByBalls: call.eval.earlyByBalls,
          nearMissBy: call.eval.nearMissBy,
          streak: call.streakAfter ?? 0,
          iqDelta: call.iqDelta ?? 0,
          tone,
          lang,
        }),
      });
      const body = (await response.json()) as {
        caption?: unknown;
        source?: unknown;
      };
      if (!response.ok || typeof body.caption !== "string" || !body.caption) {
        throw new Error("Bad caption response");
      }
      next = {
        caption: body.caption,
        source: body.source === "ai" ? "ai" : "fallback",
      };
    } catch {
      next = {
        caption: fallbackCaption(call, tone, lang),
        source: "fallback",
      };
    }
    if (requestId !== latestRequest.current) return;
    updateCallCaption(call.id, next.caption, next.source);
    setWriting(false);
    setAction(next.source === "ai" ? "" : "AI is resting. Showing a classic line.");
  }

  // First open of a receipt: ask the model once. Reopening reuses the saved line.
  useEffect(() => {
    if (askedOnOpen.current || call.caption !== undefined) return;
    askedOnOpen.current = true;
    void writeCaption(call.tone, call.lang);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function setPresentation(tone: Call["tone"], lang: Call["lang"]) {
    if (tone === call.tone && lang === call.lang) return;
    updateCallPresentation(call.id, tone, lang);
    // Show the matching classic line instantly, then let the model improve it.
    updateCallCaption(call.id, fallbackCaption(call, tone, lang), "fallback");
    void writeCaption(tone, lang);
  }

  function regenerate() {
    void writeCaption(call.tone, call.lang);
  }

  async function share() {
    if (!receiptRef.current) return;
    setAction("Preparing PNG…");
    try {
      const result = await shareReceiptPng(receiptRef.current, caption);
      setAction(result === "shared" ? "Shared" : "PNG downloaded");
    } catch {
      setAction("Could not share. Try download.");
    }
  }

  const stamp =
    call.eval.status === "WON"
      ? call.eval.earlyByBalls !== undefined
        ? `CALLED IT · ${call.eval.earlyByBalls} BALLS EARLY`
        : "CALLED IT"
      : call.eval.status === "LOST"
        ? call.eval.nearMissBy !== undefined
          ? "SO CLOSE"
          : "NOT QUITE"
        : "VOID";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-3 py-5"
      role="dialog"
      aria-modal="true"
      aria-label="Call receipt"
    >
      <div className="max-h-[94dvh] w-full max-w-[390px] overflow-y-auto">
        <div
          ref={receiptRef}
          className="receipt-paper mx-auto w-full max-w-[360px] bg-paper px-5 py-6 text-ink shadow-app"
          style={{
            backgroundImage:
              "radial-gradient(rgba(27,27,27,.08) 0.6px, transparent 0.7px)",
            backgroundSize: "5px 5px",
          }}
        >
          <p className="text-center font-mono text-xs font-bold">
            ★ CALL-IT RECEIPTS ★
          </p>
          <p className="mt-2 text-center font-mono text-[10px]">
            IND v PAK · T20 WC · MCG
          </p>
          <div className="my-4 border-t border-dashed border-ink" />
          <p className="font-mono text-[11px]">
            CALL <strong>{call.rawText}</strong>
          </p>
          <p className="mt-2 font-mono text-[11px]">
            LOCKED {call.lock.over}.{call.lock.ball} · {call.lock.scoreText}
          </p>
          <div className="my-4 border-t border-dashed border-ink" />
          <p className="font-mono text-[11px]">
            CHANCE <strong>{Math.round(call.chance * 100)}%</strong>{" "}
            {call.boldness.toUpperCase()}
          </p>
          <div className="my-4 flex items-center justify-between gap-3">
            <p className="font-mono text-[11px]">VERDICT</p>
            <p
              className={`rotate-[-6deg] border-2 px-3 py-2 text-center font-mono text-sm font-bold ${
                call.eval.status === "WON"
                  ? "border-stamp-green text-stamp-green"
                  : call.eval.status === "LOST"
                    ? "border-stamp-red text-stamp-red"
                    : "border-ink text-ink"
              }`}
            >
              {stamp}
            </p>
          </div>
          <p className="mt-3 text-center font-display text-lg font-bold">
            “{caption}”
          </p>
          <p className="mt-5 text-center font-mono text-[9px]">
            Just for fun. No money, no prizes.
          </p>
        </div>

        <div className="mt-3 rounded-app border border-line bg-surface p-3">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <p className="mb-1 text-xs text-muted">Tone</p>
              <div className="flex rounded-app-sm border border-line p-1">
                {(["hype", "roast", "analyst"] as const).map((tone) => (
                  <button
                    key={tone}
                    type="button"
                    onClick={() => setPresentation(tone, call.lang)}
                    className={`h-9 flex-1 text-xs ${call.tone === tone ? "rounded-lg bg-accent text-ink" : "text-muted"}`}
                  >
                    {tone[0].toUpperCase() + tone.slice(1)}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-1 text-xs text-muted">Language</p>
              <div className="flex rounded-app-sm border border-line p-1">
                {(["en", "hinglish"] as const).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => setPresentation(call.tone, lang)}
                    className={`h-9 flex-1 text-xs ${call.lang === lang ? "rounded-lg bg-accent text-ink" : "text-muted"}`}
                  >
                    {lang === "en" ? "EN" : "हिंग्लिश"}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2">
            <button type="button" onClick={regenerate} disabled={writing} className="h-11 rounded-app-sm border border-line text-sm disabled:opacity-50">
              Regenerate
            </button>
            <button type="button" onClick={share} disabled={writing} className="h-11 rounded-app-sm bg-accent text-sm font-bold text-ink disabled:opacity-50">
              Share
            </button>
            <button type="button" onClick={onClose} className="h-11 rounded-app-sm border border-line text-sm">
              Close
            </button>
          </div>
          {action && <p className="mt-2 text-center text-xs text-muted">{action}</p>}
        </div>
      </div>
    </div>
  );
}
