import { boldnessForChance, estimateChance } from "../engine/chance";
import type { Claim, MatchState } from "../engine/types";
import type { ParseFailureReason } from "../ai/types";
import type { Suggestion } from "../engine/suggestions";
import { adjustedInterpretation, claimDetails, tweakEndOver } from "../lib/claimDetails";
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
  onConfirmChange: (confirm: ConfirmCall) => void;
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
  onConfirmChange,
  onConfirmClose,
  onConfirmLock,
  onRejectClose,
  onQuickCall,
  onSuggestionRetry,
}: Props) {
  const chance = confirm ? estimateChance(confirm.claim, state) : null;
  const details = confirm ? claimDetails(confirm.claim) : [];
  const canTweak = Boolean(
    confirm &&
      (confirm.assumptions?.length || (confirm.confidence ?? 1) < 0.75) &&
      confirm.claim.window.end.type === "OVER_END",
  );
  const previousClaim = confirm ? tweakEndOver(confirm.claim, state, -1) : null;
  const nextClaim = confirm ? tweakEndOver(confirm.claim, state, 1) : null;
  function applyTweak(claim: Claim | null) {
    if (!confirm || !claim || claim.window.end.type !== "OVER_END") return;
    onConfirmChange({
      ...confirm,
      claim,
      interpretation: adjustedInterpretation(confirm.interpretation, claim.window.end.over),
      error: undefined,
    });
  }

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
            <dl className="mt-4 flex flex-wrap gap-2" aria-label="Call details">
              {details.map((detail) => (
                <div
                  key={detail.label}
                  className="rounded-full border border-line bg-surface-2 px-3 py-1.5 text-xs"
                >
                  <dt className="sr-only">{detail.label}</dt>
                  <dd>
                    <span className="text-muted">{detail.label} </span>
                    <strong>{detail.value}</strong>
                  </dd>
                </div>
              ))}
            </dl>
            {confirm.assumptions && confirm.assumptions.length > 0 && (
              <p className="mt-3 rounded-app-sm border border-pending/40 bg-pending/10 p-3 text-sm text-pending">
                {confirm.assumptions[0]}
              </p>
            )}
            {canTweak && confirm.claim.window.end.type === "OVER_END" && (
              <div className="mt-3 flex items-center justify-between gap-2 rounded-app-sm border border-line bg-surface-2 p-2 text-sm">
                <span className="text-muted">Adjust window</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => applyTweak(previousClaim)}
                    disabled={!previousClaim}
                    className="h-9 min-w-9 rounded-full border border-line disabled:opacity-40"
                    aria-label="End one over earlier"
                  >
                    ◀
                  </button>
                  <span className="min-w-28 text-center font-mono text-xs">
                    Through over {confirm.claim.window.end.over}
                  </span>
                  <button
                    type="button"
                    onClick={() => applyTweak(nextClaim)}
                    disabled={!nextClaim}
                    className="h-9 min-w-9 rounded-full border border-line disabled:opacity-40"
                    aria-label="End one over later"
                  >
                    ▶
                  </button>
                </div>
              </div>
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
                  {Math.round(chance * 100)}% ·{" "}
                  <span className="rounded-full bg-accent px-2 py-1 font-mono text-[10px] text-ink">
                    {boldnessForChance(chance)}
                  </span>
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
