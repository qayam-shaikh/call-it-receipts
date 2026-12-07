"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Call } from "../engine/types";
import { useGameStore } from "../store/useGameStore";
import { fallbackCaption } from "../ai/fallbackCaptions";
import {
  barcodeBars,
  iqLine,
  receiptNumber,
  shareText,
  siteHost,
  stampText,
  stampTone,
  streakLine,
  whatsappUrl,
  type StampTone,
} from "../lib/receipt";
import { copyText, downloadReceiptPng, shareReceiptPng } from "../lib/share";
import Dialog from "./Dialog";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL;

/**
 * The paper prints for 900 ms and the stamp lands about 300 ms later
 * (globals.css). PNG export waits for this: html-to-image re-renders the card
 * from animation time zero, so an unfinished stamp would be missing.
 */
const PRINT_MS = 1300;

const STAMP_CLASS: Record<StampTone, string> = {
  won: "border-stamp-green text-stamp-green",
  lost: "border-stamp-red text-stamp-red",
  void: "border-neutral-500 text-neutral-500",
};

interface Props {
  call: Call;
  onClose: () => void;
}

function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 font-mono text-[11px]">
      <span>{label}</span>
      <span className="text-right font-bold">{children}</span>
    </div>
  );
}

export default function ReceiptModal({ call, onClose }: Props) {
  const receiptRef = useRef<HTMLDivElement>(null);
  const [action, setAction] = useState("");
  const { updateCallCaption, updateCallPresentation } = useGameStore();
  const [writing, setWriting] = useState(false);
  const [printed, setPrinted] = useState(false);
  // Only the newest caption request may update the receipt.
  const latestRequest = useRef(0);
  const askedOnOpen = useRef(false);

  const caption = call.caption ?? fallbackCaption(call, call.tone, call.lang);

  useEffect(() => {
    const timer = setTimeout(() => setPrinted(true), PRINT_MS);
    return () => clearTimeout(timer);
  }, []);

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
      const result = await shareReceiptPng(
        receiptRef.current,
        shareText(caption, SITE_URL),
      );
      // A closed share sheet is the fan's choice, not an error: say nothing.
      setAction(
        result === "shared"
          ? "Shared"
          : result === "downloaded"
            ? "PNG downloaded"
            : "",
      );
    } catch {
      setAction("Could not make the PNG. Try Download.");
    }
  }

  async function download() {
    if (!receiptRef.current) return;
    setAction("Preparing PNG…");
    try {
      await downloadReceiptPng(receiptRef.current);
      setAction("PNG downloaded");
    } catch {
      setAction("Could not make the PNG. Try again.");
    }
  }

  async function copyCaption() {
    const copied = await copyText(shareText(caption, SITE_URL));
    setAction(copied ? "Caption copied" : "Could not copy. Select the text instead.");
  }

  const iq = iqLine(call);
  const streak = streakLine(call);
  const tone = stampTone(call.eval.status);

  return (
    <Dialog
      onClose={onClose}
      label="Call receipt"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-3 py-5"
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

          <dl className="space-y-1.5 font-mono text-[11px]">
            <div className="grid grid-cols-[4.5rem_1fr] gap-2">
              <dt>CALL</dt>
              <dd className="font-bold">“{call.rawText}”</dd>
            </div>
            <div className="grid grid-cols-[4.5rem_1fr] gap-2">
              <dt>LOCKED</dt>
              <dd className="font-bold">
                {call.lock.over}.{call.lock.ball} ({call.lock.scoreText})
              </dd>
            </div>
            {call.settledText && (
              <div className="grid grid-cols-[4.5rem_1fr] gap-2">
                <dt>SETTLED</dt>
                <dd className="font-bold">{call.settledText}</dd>
              </div>
            )}
          </dl>
          <div className="my-4 border-t border-dashed border-ink" />

          <div className="space-y-1.5">
            <Line label="CHANCE AT CALL">
              {Math.round(call.chance * 100)}% {call.boldness.toUpperCase()}
            </Line>
            <div className="flex items-center justify-between gap-3 py-2">
              <p className="font-mono text-[11px]">VERDICT</p>
              <p
                className={`receipt-stamp ${printed ? "" : "receipt-stamp-print"} max-w-[200px] border-2 px-3 py-2 text-center font-mono text-sm font-bold leading-tight ${STAMP_CLASS[tone]}`}
              >
                {stampText(call.eval)}
              </p>
            </div>
            {iq && <Line label="CALL IQ">{iq}</Line>}
            {streak && <Line label="STREAK">{streak}</Line>}
          </div>
          <div className="my-4 border-t border-dashed border-ink" />

          <p className="text-center font-display text-lg font-bold">
            “{caption}”
          </p>

          <div
            className="mt-4 flex h-9 items-stretch justify-center"
            aria-hidden="true"
          >
            {barcodeBars(call.id).map((width, index) => (
              <span
                key={index}
                style={{ width: width * 2 }}
                className={index % 2 === 0 ? "bg-ink" : ""}
              />
            ))}
          </div>
          <p className="mt-2 text-center font-mono text-[10px]">
            {receiptNumber(call.receiptNo)} · {siteHost(SITE_URL)}
          </p>
          <p className="mt-2 text-center font-mono text-[9px]">
            Just for fun. No money, no prizes.
          </p>
        </div>

        <div className="mt-3 rounded-app border border-line bg-surface p-3">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <p className="mb-1 text-xs text-muted">Tone</p>
              <div className="flex rounded-app-sm border border-line p-1">
                {(["hype", "roast", "analyst"] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setPresentation(option, call.lang)}
                    className={`h-9 flex-1 text-xs ${call.tone === option ? "rounded-lg bg-accent text-ink" : "text-muted"}`}
                  >
                    {option[0].toUpperCase() + option.slice(1)}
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
            <button type="button" onClick={share} disabled={writing || !printed} className="h-11 rounded-app-sm bg-accent text-sm font-bold text-ink disabled:opacity-50">
              Share
            </button>
            <button type="button" onClick={onClose} className="h-11 rounded-app-sm border border-line text-sm">
              Close
            </button>
          </div>
          <div className="mt-2 grid grid-cols-3 gap-2">
            <button type="button" onClick={download} disabled={writing || !printed} className="h-11 rounded-app-sm border border-line text-sm disabled:opacity-50">
              Download PNG
            </button>
            <button type="button" onClick={copyCaption} disabled={writing} className="h-11 rounded-app-sm border border-line text-sm disabled:opacity-50">
              Copy caption
            </button>
            <a
              href={whatsappUrl(caption, SITE_URL)}
              target="_blank"
              rel="noopener noreferrer"
              aria-disabled={writing}
              className={`flex h-11 items-center justify-center rounded-app-sm border border-line text-sm ${writing ? "pointer-events-none opacity-50" : ""}`}
            >
              WhatsApp
            </a>
          </div>
          {action && (
            <p className="mt-2 text-center text-xs text-muted" role="status">
              {action}
            </p>
          )}
        </div>
      </div>
    </Dialog>
  );
}
