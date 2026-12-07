import type {
  BallEvent,
  Claim,
  Comparator,
  EvalState,
  MatchMeta,
  Measure,
} from "./types";

const RETIRED_KINDS = new Set(["retired hurt", "retired not out"]);

function isRetired(kind: string): boolean {
  return RETIRED_KINDS.has(kind.toLowerCase());
}

function lockInnings(
  events: readonly BallEvent[],
  lockCursor: number,
): 1 | 2 {
  const next = events[lockCursor];
  if (next) return next.innings;
  const last = events[lockCursor - 1];
  return last?.innings ?? 1;
}

function countsToward(event: BallEvent, claim: Claim): boolean {
  const filters = claim.filters;

  if (filters.battingTeam && event.battingTeam !== filters.battingTeam) {
    return false;
  }

  switch (claim.measure) {
    case "WICKET": {
      if (!event.wicket) return false;
      const kind = event.wicket.kind.toLowerCase();
      if (isRetired(kind)) return false;
      if (
        filters.bowler &&
        !(event.wicket.creditedToBowler && event.bowler === filters.bowler)
      ) {
        return false;
      }
      if (
        filters.dismissedBatter &&
        event.wicket.playerOut !== filters.dismissedBatter
      ) {
        return false;
      }
      if (
        filters.dismissalKinds &&
        !filters.dismissalKinds.some(
          (allowed) => allowed.toLowerCase() === kind,
        )
      ) {
        return false;
      }
      return true;
    }
    case "BOUNDARY":
      return event.isBoundary && (!filters.batter || event.batter === filters.batter);
    case "FOUR":
      return event.isFour && (!filters.batter || event.batter === filters.batter);
    case "SIX":
      return event.isSix && (!filters.batter || event.batter === filters.batter);
    case "DOT":
      return event.isDot && (!filters.batter || event.batter === filters.batter);
    case "WIDE":
      return event.extrasType === "wides";
    case "NO_BALL":
      return event.extrasType === "noballs";
    case "RUNS_BAT":
      return Boolean(filters.batter) && event.batter === filters.batter;
    case "RUNS_TOTAL":
      return !filters.battingTeam || event.battingTeam === filters.battingTeam;
    case "MATCH_RESULT":
      return false;
  }
}

function amountFor(event: BallEvent, measure: Measure): number {
  if (measure === "RUNS_BAT") return event.runsBat;
  if (measure === "RUNS_TOTAL") return event.runsTotal;
  return 1;
}

function baselineValue(
  claim: Claim,
  events: readonly BallEvent[],
  lockCursor: number,
  lockInn: 1 | 2,
): number {
  if (claim.countFrom !== "INNINGS_START") return 0;

  let value = 0;
  for (let index = 0; index < lockCursor; index += 1) {
    const event = events[index];
    if (event.innings !== lockInn) continue;
    if (!countsToward(event, claim)) continue;
    value += amountFor(event, claim.measure);
  }
  return value;
}

function closesWindow(
  claim: Claim,
  event: BallEvent,
  lockInn: 1 | 2,
  legalBallsUsed: number,
  lastMatchIdx: number,
): boolean {
  const end = claim.window.end;

  // MATCH_END is the only window that may outlive the lock innings.
  if (end.type === "MATCH_END") return event.idx === lastMatchIdx;

  // Every other window dies with the innings it was locked in.
  if (event.innings === lockInn && event.isLastOfInnings) return true;

  switch (end.type) {
    case "OVER_END":
      return (
        event.innings === end.innings &&
        event.over === end.over &&
        event.isLastOfOver
      );
    case "BALLS":
      return legalBallsUsed >= end.n;
    case "INNINGS_END":
      return event.innings === lockInn && event.isLastOfInnings;
    case "BATTER_OUT":
      return (
        event.wicket !== null &&
        !isRetired(event.wicket.kind) &&
        event.wicket.playerOut === end.batter
      );
  }
}

function finalStatus(
  comparator: Comparator,
  value: number,
  target: number,
): "WON" | "LOST" {
  switch (comparator) {
    case ">=":
      return value >= target ? "WON" : "LOST";
    case ">":
      return value > target ? "WON" : "LOST";
    case "<=":
      return value <= target ? "WON" : "LOST";
    case "<":
      return value < target ? "WON" : "LOST";
    case "==":
      return value === target ? "WON" : "LOST";
  }
}

function earlyStatus(
  comparator: Comparator,
  value: number,
  target: number,
): "WON" | "LOST" | null {
  switch (comparator) {
    case ">=":
      return value >= target ? "WON" : null;
    case ">":
      return value > target ? "WON" : null;
    case "<=":
      return value > target ? "LOST" : null;
    case "<":
      return value >= target ? "LOST" : null;
    case "==":
      return value > target ? "LOST" : null;
  }
}

/**
 * "SO CLOSE" is only for a call that fell a little short of its target when
 * the window CLOSED. Early losses (an overshoot on "no X", "at most N") are
 * not near misses, and `<` / `<=` have no shortfall to measure. The caller
 * only invokes this on window close, which is what `==` requires.
 */
function nearMissBy(claim: Claim, value: number): number | undefined {
  if (typeof claim.target !== "number") return undefined;
  const target = claim.target;

  let shortfall: number;
  switch (claim.comparator) {
    case ">=":
      shortfall = target - value;
      break;
    case ">":
      shortfall = target + 1 - value;
      break;
    case "==":
      shortfall = Math.abs(target - value);
      break;
    default:
      return undefined;
  }

  const tolerance = Math.max(1, Math.round(0.1 * target));
  return shortfall >= 1 && shortfall <= tolerance ? shortfall : undefined;
}

function earlyByBallsFor(
  claim: Claim,
  event: BallEvent,
  legalBallsUsed: number,
): number | undefined {
  const end = claim.window.end;
  if (end.type === "OVER_END") {
    return Math.max(
      0,
      (end.over - event.over) * 6 + (6 - event.legalBallsInOverAfter),
    );
  }
  if (end.type === "BALLS") {
    return Math.max(0, end.n - legalBallsUsed);
  }
  return undefined;
}

function legalBallsTotal(
  events: readonly BallEvent[],
  lockCursor: number,
  claim: Claim,
  lockInn: 1 | 2,
): number | undefined {
  const end = claim.window.end;
  if (end.type === "BALLS") return end.n;
  if (end.type === "BATTER_OUT" || end.type === "MATCH_END") return undefined;

  const endInnings = end.type === "OVER_END" ? end.innings : lockInn;
  const endOver = end.type === "OVER_END" ? end.over : 20;
  let total = 0;

  for (let index = lockCursor; index < events.length; index += 1) {
    const event = events[index];
    if (
      claim.window.fromOver !== undefined &&
      event.innings === lockInn &&
      event.over < claim.window.fromOver
    ) {
      continue;
    }
    if (event.innings !== endInnings) break;
    if (event.over > endOver) break;
    if (event.legal) total += 1;
  }

  return total;
}

export function evaluate(
  claim: Claim,
  events: readonly BallEvent[],
  lockCursor: number,
  cursor: number,
  meta: MatchMeta,
): EvalState {
  const safeLock = Math.max(0, Math.min(lockCursor, events.length));
  const safeCursor = Math.max(safeLock, Math.min(cursor, events.length));
  const lockInn = lockInnings(events, safeLock);

  if (claim.measure === "MATCH_RESULT") {
    const lastIdx = events.length - 1;
    const resolved = safeCursor > 0 && safeCursor - 1 >= lastIdx;
    let status: EvalState["status"] = "PENDING";
    let value = 0;

    if (resolved) {
      if (meta.winner === null) {
        status = "VOID";
      } else if (meta.winner === claim.target) {
        status = "WON";
        value = 1;
      } else {
        status = "LOST";
      }
    }

    return {
      status,
      value,
      windowClosed: resolved,
      resolvedAtIdx: resolved ? lastIdx : undefined,
      progress: { legalBallsUsed: 0 },
    };
  }

  const target =
    typeof claim.target === "number" ? claim.target : Number.NaN;
  const lastMatchIdx = events.length - 1;
  let value = baselineValue(claim, events, safeLock, lockInn);
  let legalBallsUsed = 0;
  let status: EvalState["status"] = "PENDING";
  let windowClosed = false;
  let resolvedAtIdx: number | undefined;
  let earlyByBalls: number | undefined;
  let nearMiss: number | undefined;

  for (let index = safeLock; index < safeCursor; index += 1) {
    const event = events[index];

    if (
      claim.window.fromOver !== undefined &&
      event.innings === lockInn &&
      event.over < claim.window.fromOver
    ) {
      continue;
    }

    if (event.legal) legalBallsUsed += 1;

    if (countsToward(event, claim)) {
      value += amountFor(event, claim.measure);
    }

    if (closesWindow(claim, event, lockInn, legalBallsUsed, lastMatchIdx)) {
      windowClosed = true;
      status = finalStatus(claim.comparator, value, target);
      resolvedAtIdx = event.idx;
      if (status === "LOST") nearMiss = nearMissBy(claim, value);
      break;
    }

    const early = earlyStatus(claim.comparator, value, target);
    if (early) {
      status = early;
      resolvedAtIdx = event.idx;
      if (early === "WON") {
        earlyByBalls = earlyByBallsFor(claim, event, legalBallsUsed);
      }
      break;
    }
  }

  return {
    status,
    value,
    windowClosed,
    resolvedAtIdx,
    earlyByBalls,
    nearMissBy: nearMiss,
    progress: {
      legalBallsUsed,
      legalBallsTotal: legalBallsTotal(events, safeLock, claim, lockInn),
    },
  };
}
