"use client";

import { useState } from "react";
import Link from "next/link";
import ReceiptModal from "../../components/ReceiptModal";
import IqSparkline from "../../components/IqSparkline";
import { iqTitle, winRate } from "../../engine/scoring";
import type { Call } from "../../engine/types";
import { useGameStore } from "../../store/useGameStore";
import { useStoreReady } from "../../store/useStoreReady";

export default function ReceiptsPage() {
  const { calls, profile } = useGameStore();
  const storeReady = useStoreReady();
  const resolved = calls.filter((call) => call.eval.status !== "PENDING");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = calls.find((call) => call.id === selectedId) ?? null;
  const wonCalls = resolved.filter((call) => call.eval.status === "WON");
  const boldest = wonCalls.reduce<Call | null>(
    (best, call) => (!best || call.chance < best.chance ? call : best),
    null,
  );

  if (!storeReady) {
    return (
      <main id="main-content" className="mx-auto min-h-dvh w-full max-w-[460px] px-4 pt-5">
        <p className="font-display text-2xl font-extrabold">CALL-IT</p>
        <p className="mt-6 font-mono text-xs text-muted" role="status">
          Loading receipts…
        </p>
      </main>
    );
  }

  return (
    <main id="main-content" className="mx-auto min-h-dvh w-full max-w-[460px] px-4 pb-10 pt-5">
      <header className="flex items-center justify-between">
        <Link href="/" className="font-display text-2xl font-extrabold">
          CALL-IT
        </Link>
        <span className="rounded-full border border-accent/40 bg-accent px-3 py-1.5 font-mono text-xs font-bold text-ink">
          IQ {profile.callIQ}
        </span>
      </header>

      <section className="mt-5 rounded-app border border-line bg-surface p-4">
        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-accent">
          {iqTitle(profile.callIQ)}
        </p>
        <IqSparkline values={profile.iqHistory} />
        <div className="mt-3 grid grid-cols-4 gap-2 text-center">
          <div>
            <strong className="block text-xl">{Math.round(winRate(profile) * 100)}%</strong>
            <span className="text-xs text-muted">Win rate</span>
          </div>
          <div>
            <strong className="block text-xl">{profile.bestStreak}</strong>
            <span className="text-xs text-muted">Best streak</span>
          </div>
          <div>
            <strong className="block text-xl">{profile.won}</strong>
            <span className="text-xs text-muted">Wins</span>
          </div>
          <div>
            <strong className="block text-xl">
              {boldest ? `${Math.round(boldest.chance * 100)}%` : "—"}
            </strong>
            <span className="text-xs text-muted">Boldest</span>
          </div>
        </div>
      </section>

      <h1 className="mt-6 font-display text-2xl font-bold">Receipts</h1>
      {resolved.length === 0 ? (
        <div className="mt-3 rotate-[-1deg] rounded-app border border-dashed border-line bg-paper/5 p-8 text-center">
          <p className="font-mono text-sm text-muted">Your first call prints here.</p>
        </div>
      ) : (
        <div className="mt-3 grid grid-cols-2 gap-3">
          {resolved.map((call) => (
            <button
              key={call.id}
              type="button"
              onClick={() => setSelectedId(call.id)}
              className="min-h-36 rounded-app border border-line bg-paper p-3 text-left text-ink"
            >
              <p className="font-mono text-[9px]">CALL-IT RECEIPT</p>
              <p className="mt-3 line-clamp-3 font-display text-sm font-bold">
                {call.rawText}
              </p>
              <p className={`mt-4 font-mono text-xs font-bold ${
                call.eval.status === "WON" ? "text-stamp-green" : call.eval.status === "LOST" ? "text-stamp-red" : "text-ink"
              }`}>
                {call.eval.status === "WON" ? "CALLED IT" : call.eval.status === "LOST" ? "NOT QUITE" : "VOID"}
              </p>
            </button>
          ))}
        </div>
      )}

      {selected && (
        <ReceiptModal call={selected} onClose={() => setSelectedId(null)} />
      )}
      <footer className="mt-8 text-center font-mono text-[9px] text-muted">
        Just for fun. No money, no prizes.
      </footer>
    </main>
  );
}
