import type { BallEvent, MatchMeta, MatchState } from "./types";

export const MAX_LEGAL_BALLS_IN_INNINGS = 120;
export const NEXT_OVER_INTERVAL_MS = 150;

export function speedIntervalMs(speed: 1 | 2 | 4): number {
  return 3000 / speed;
}

export function overBreakMs(speed: 1 | 2 | 4): number {
  return 1200 / speed;
}

/**
 * Wait before delivering the delivery at `cursor`. The over break belongs
 * AFTER the last ball of an over, so it is added when the delivery that was
 * just shown (`cursor - 1`) closed its over.
 */
export function delayBeforeNext(
  events: readonly BallEvent[],
  cursor: number,
  speed: 1 | 2 | 4,
): number {
  const base = speedIntervalMs(speed);
  const previous = cursor > 0 ? events[cursor - 1] : undefined;
  return previous?.isLastOfOver ? base + overBreakMs(speed) : base;
}

export function ballLabel(event: BallEvent): string {
  if (event.wicket) return "W";
  if (event.extrasType === "wides") return "wd";
  if (event.extrasType === "noballs") return "nb";
  if (event.runsTotal === 0) return "0";
  if (event.isBoundary) return String(event.runsBat);
  return String(event.runsTotal);
}

/**
 * Cursor of the first delivery at the start of `innings.over`.
 * `?start=2.12` means the beginning of the 12th over of the second innings.
 */
export function cursorForStart(
  events: readonly BallEvent[],
  innings: 1 | 2,
  over: number,
): number {
  const index = events.findIndex(
    (event) => event.innings === innings && event.over === over,
  );
  return index === -1 ? events.length : index;
}

/**
 * Cursor after the over that is about to be bowled at `cursor`.
 * Used by the "Next over" fast-forward button.
 */
export function nextOverCursor(
  events: readonly BallEvent[],
  cursor: number,
): number {
  const next = events[cursor];
  if (!next) return events.length;

  for (let index = cursor; index < events.length; index += 1) {
    const event = events[index];
    if (event.innings !== next.innings || event.over !== next.over) {
      return index;
    }
  }
  return events.length;
}

export function countLegalBallsInInnings(
  events: readonly BallEvent[],
  cursor: number,
  innings: 1 | 2,
): number {
  let count = 0;
  for (let index = 0; index < cursor && index < events.length; index += 1) {
    const event = events[index];
    if (event.innings === innings && event.legal) count += 1;
  }
  return count;
}

/**
 * Derive the public match state at a cursor.
 *
 * Only the identity/schedule fields of the next delivery (innings, over,
 * striker, non-striker, bowler) may be read. Its outcome fields and every
 * later delivery stay hidden, which is what keeps the AI honest and the
 * fan from seeing the future.
 */
export function deriveState(
  events: readonly BallEvent[],
  cursor: number,
  meta: MatchMeta,
): MatchState {
  const safeCursor = Math.max(0, Math.min(cursor, events.length));
  const nextEvent = events[safeCursor];
  const lastDelivered = safeCursor > 0 ? events[safeCursor - 1] : undefined;

  const innings: 1 | 2 = nextEvent?.innings ?? lastDelivered?.innings ?? 1;
  const battingTeam =
    nextEvent?.battingTeam ?? lastDelivered?.battingTeam ?? meta.teams[0];
  const bowlingTeam =
    nextEvent?.bowlingTeam ?? lastDelivered?.bowlingTeam ?? meta.teams[1];
  const over = nextEvent?.over ?? lastDelivered?.over ?? 1;

  const lastWasThisInnings = lastDelivered?.innings === innings;
  const score = lastWasThisInnings ? lastDelivered.scoreAfter : 0;
  const wickets = lastWasThisInnings ? lastDelivered.wicketsAfter : 0;

  const lastWasThisOver = lastWasThisInnings && lastDelivered.over === over;
  const legalBallsInOver = lastWasThisOver
    ? lastDelivered.legalBallsInOverAfter
    : 0;

  const legalBallsInInnings = countLegalBallsInInnings(events, safeCursor, innings);
  const legalBallsLeftInnings = Math.max(
    0,
    MAX_LEGAL_BALLS_IN_INNINGS - legalBallsInInnings,
  );

  const striker = nextEvent?.batter ?? lastDelivered?.batter ?? "";
  const nonStriker = nextEvent?.nonStriker ?? lastDelivered?.nonStriker ?? "";
  const bowler = nextEvent?.bowler ?? lastDelivered?.bowler ?? "";

  const batterRuns: Record<string, number> = {};
  for (const batter of new Set([striker, nonStriker])) {
    if (!batter) continue;
    let runs = 0;
    for (let index = 0; index < safeCursor; index += 1) {
      const event = events[index];
      if (event.innings === innings && event.batter === batter) {
        runs += event.runsBat;
      }
    }
    batterRuns[batter] = runs;
  }

  const delivered = events.slice(0, safeCursor);
  const last12 = delivered.slice(-12).map((event) => ({
    label: ballLabel(event),
  }));

  return {
    innings,
    over,
    legalBallsInOver,
    score,
    wickets,
    battingTeam,
    bowlingTeam,
    striker,
    nonStriker,
    bowler,
    target: innings === 2 ? meta.target : undefined,
    legalBallsLeftInnings,
    batterRuns,
    last12,
    roster: meta.rosters,
  };
}
