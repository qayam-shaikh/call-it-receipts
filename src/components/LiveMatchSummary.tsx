import { ballLabel } from "../engine/replay";
import type { BallEvent, MatchMeta, MatchState, Profile } from "../engine/types";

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

interface Props {
  profile: Profile;
  state: MatchState;
  meta: MatchMeta;
  deliveries: readonly BallEvent[];
}

/** The live score, active players, and the last twelve deliveries. */
export default function LiveMatchSummary({
  profile,
  state,
  meta,
  deliveries,
}: Props) {
  const needed =
    state.innings === 2 && meta.target
      ? Math.max(0, meta.target - state.score)
      : null;

  return (
    <>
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
          {deliveries.length === 0 ? (
            <span className="text-sm text-muted">Waiting for the replay</span>
          ) : (
            deliveries.map((event) => (
              <span
                key={event.idx}
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border font-mono text-xs ${ballClass(event)}`}
              >
                {ballLabel(event)}
              </span>
            ))
          )}
        </div>
      </section>
    </>
  );
}
