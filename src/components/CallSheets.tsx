import { boldnessForChance, estimateChance } from "../engine/chance";
import type { Claim, MatchState } from "../engine/types";
import type { ParseFailureReason } from "../ai/types";
import type { Suggestion } from "../engine/suggestions";
import Dialog from "./Dialog";

export interface ConfirmCall {
  rawText: string;
  claim: Claim;
  interpretation: string;
  confidence?: number;
  assumptions?: string[];
  /** Shown inside the sheet when "Lock it" is refused. */
  error?: string;
}

export interface RejectCall {
  reason: ParseFailureReason;
  message: string;
  suggestions: string[];
  /** Deterministic quick calls: tapping one skips the AI and opens the confirm sheet. */
  chips?: Suggestion[];
}

interface Props {
  confirm: ConfirmCall | null;
  reject: RejectCall | null;
  state: MatchState;
  onConfirmClose: () => void;
  onConfirmLock: () => void;
  onRejectClose: () => void;
  onQuickCall: (suggestion: Suggestion) => void;
  onSuggestionRetry: (suggestion: string) => void;
}

/** The two fan-decision sheets that sit above the replay. */
export default function CallSheets({
  confirm,
  reject,
  state,
  onConfirmClose,
  onConfirmLock,
  onRejectClose,
  onQuickCall,
  onSuggestionRetry,
}: Props) {
  const chance = confirm ? estimateChance(confirm.claim, state) : null;

  return (
    <>
      {confirm && chance !== null && (
        <Dialog
          onClose={onConfirmClose}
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
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted">Chance at call</span>
                <strong>
                  {Math.round(chance * 100)}% · {boldnessForChance(chance)}
                </strong>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-line">
                <div
                  className="h-full rounded-full bg-accent"
                  style={{ width: `${Math.round(chance * 100)}%` }}
                />
              </div>
            </div>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onConfirmClose}
                className="h-12 rounded-app-sm border border-line"
              >
                Edit
              </button>
              <button
                type="button"
                onClick={onConfirmLock}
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
          onClose={onRejectClose}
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
                    onClick={() => onQuickCall(chip)}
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
                    onClick={() => onSuggestionRetry(suggestion)}
                    className="min-h-11 w-full rounded-app-sm border border-line bg-surface-2 px-3 text-left text-sm"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={onRejectClose}
              className="mt-4 h-12 w-full rounded-app-sm border border-line"
            >
              Back
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
