import Link from "next/link";
import type { FormEvent } from "react";
import type { MatchState } from "../engine/types";
import type { Suggestion } from "../engine/suggestions";

interface Props {
  state: MatchState;
  suggestions: readonly Suggestion[];
  text: string;
  parsing: boolean;
  micSupported: boolean;
  onTextChange: (text: string) => void;
  onTextFocus: () => void;
  onSuggestion: (suggestion: Suggestion) => void;
  onSubmit: () => void;
  onMic: () => void;
}

/** Fixed composer and navigation, hidden once the innings has no balls left. */
export default function CallComposer({
  state,
  suggestions,
  text,
  parsing,
  micSupported,
  onTextChange,
  onTextFocus,
  onSuggestion,
  onSubmit,
  onMic,
}: Props) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSubmit();
  }

  return (
    <section className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-bg/95 px-4 pb-[calc(12px+env(safe-area-inset-bottom))] pt-3 backdrop-blur">
      <div className="mx-auto max-w-[460px]">
        {state.legalBallsLeftInnings > 0 && (
          <div className="mb-2 grid grid-cols-3 gap-2">
            {suggestions.slice(0, 3).map((suggestion) => (
              <button
                key={suggestion.label}
                type="button"
                onClick={() => onSuggestion(suggestion)}
                className="min-h-11 rounded-full border border-line bg-surface px-2 text-xs leading-tight"
              >
                {suggestion.label}
              </button>
            ))}
          </div>
        )}
        {state.legalBallsLeftInnings > 0 && (
          <form className="mb-2 flex items-center gap-2" onSubmit={submit}>
            {micSupported && (
              <button
                type="button"
                onClick={onMic}
                className="h-11 w-11 shrink-0 rounded-full border border-line bg-surface"
                aria-label="Start voice call"
              >
                Mic
              </button>
            )}
            <input
              value={text}
              onChange={(event) => onTextChange(event.target.value)}
              onFocus={onTextFocus}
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
  );
}
