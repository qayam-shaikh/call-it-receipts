import ProgressDots from "./ProgressDots";
import type { Call } from "../engine/types";

function callStatusClass(call: Call): string {
  if (call.eval.status === "WON") return "bg-win/15 text-win";
  if (call.eval.status === "LOST") return "bg-loss/15 text-loss";
  if (call.eval.status === "VOID") return "text-muted";
  return "bg-pending/15 text-pending";
}

function callStatusText(call: Call): string {
  if (call.eval.status === "WON") return "CALLED IT";
  if (call.eval.status === "LOST") return "NOT QUITE";
  if (call.eval.status === "VOID") return "VOID";
  return "PENDING";
}

interface Props {
  calls: readonly Call[];
  huddleMode: boolean;
  onHuddleModeChange: (enabled: boolean) => void;
  onReceipt: (id: string) => void;
}

/** The active and settled calls, including their deterministic progress. */
export default function CallsList({
  calls,
  huddleMode,
  onHuddleModeChange,
  onReceipt,
}: Props) {
  return (
    <section className="mt-5" aria-labelledby="calls-heading">
      <div className="mb-2 flex items-center justify-between">
        <h2 id="calls-heading" className="font-display text-lg font-bold">
          Calls
        </h2>
        <label className="flex items-center gap-2 text-xs text-muted">
          <input
            type="checkbox"
            checked={huddleMode}
            onChange={(event) => onHuddleModeChange(event.target.checked)}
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
            <article key={call.id} className="rounded-app border border-line bg-surface p-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-semibold">{call.rawText}</p>
                  <p className="mt-1 text-xs text-muted">{call.interpretation}</p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2 py-1 font-mono text-[10px] ${callStatusClass(call)}`}
                >
                  {callStatusText(call)}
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
                    onClick={() => onReceipt(call.id)}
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
  );
}
