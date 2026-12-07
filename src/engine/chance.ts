import type { Boldness, Claim, Comparator, MatchState, Measure } from "./types";

export const PER_BALL_RATES: Partial<Record<Measure, number>> = {
  WICKET: 0.05,
  BOUNDARY: 0.15,
  FOUR: 0.1,
  SIX: 0.05,
  DOT: 0.35,
  WIDE: 0.04,
  NO_BALL: 0.005,
};

export const MIN_CHANCE = 0.02;
export const MAX_CHANCE = 0.98;

function clampChance(chance: number): number {
  if (!Number.isFinite(chance)) return MIN_CHANCE;
  return Math.min(MAX_CHANCE, Math.max(MIN_CHANCE, chance));
}

function binomialPmf(n: number, k: number, p: number): number {
  if (k < 0 || k > n) return 0;
  if (p <= 0) return k === 0 ? 1 : 0;
  if (p >= 1) return k === n ? 1 : 0;

  let pmf = Math.pow(1 - p, n);
  for (let i = 0; i < k; i += 1) {
    pmf *= ((n - i) / (i + 1)) * (p / (1 - p));
  }
  return pmf;
}

function binomialCdf(n: number, k: number, p: number): number {
  if (k < 0) return 0;
  if (k >= n) return 1;
  let sum = 0;
  for (let i = 0; i <= k; i += 1) sum += binomialPmf(n, i, p);
  return Math.min(1, Math.max(0, sum));
}

function binomialTail(
  n: number,
  p: number,
  comparator: Comparator,
  target: number,
): number {
  switch (comparator) {
    case ">=":
      if (target <= 0) return 1;
      if (target > n) return 0;
      return 1 - binomialCdf(n, target - 1, p);
    case ">":
      if (target < 0) return 1;
      if (target >= n) return 0;
      return 1 - binomialCdf(n, target, p);
    case "<=":
      if (target < 0) return 0;
      if (target >= n) return 1;
      return binomialCdf(n, target, p);
    case "<":
      if (target <= 0) return 0;
      if (target > n) return 1;
      return binomialCdf(n, target - 1, p);
    case "==":
      if (target < 0 || target > n) return 0;
      return binomialPmf(n, target, p);
  }
}

function erf(x: number): number {
  // Abramowitz & Stegun 7.1.26, |error| < 1.5e-7.
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t -
      0.284496736) *
      t +
      0.254829592) *
      t *
      Math.exp(-ax * ax);
  return sign * y;
}

function normalCdf(z: number): number {
  return 0.5 * (1 + erf(z / Math.SQRT2));
}

function normalTail(
  comparator: Comparator,
  need: number,
  mean: number,
  sigma: number,
): number {
  if (sigma <= 0) {
    switch (comparator) {
      case ">=":
        return need <= 0 ? 1 : 0;
      case ">":
        return need < 0 ? 1 : 0;
      case "<=":
        return need >= 0 ? 1 : 0;
      case "<":
        return need > 0 ? 1 : 0;
      case "==":
        return need === 0 ? 1 : 0;
    }
  }

  switch (comparator) {
    case ">=":
      return 1 - normalCdf((need - 0.5 - mean) / sigma);
    case ">":
      return 1 - normalCdf((need + 0.5 - mean) / sigma);
    case "<=":
      return normalCdf((need + 0.5 - mean) / sigma);
    case "<":
      return normalCdf((need - 0.5 - mean) / sigma);
    case "==":
      return (
        normalCdf((need + 0.5 - mean) / sigma) -
        normalCdf((need - 0.5 - mean) / sigma)
      );
  }
}

export function windowLegalBalls(claim: Claim, state: MatchState): number {
  const end = claim.window.end;
  const fromOver = claim.window.fromOver;
  let balls = 0;

  switch (end.type) {
    case "BALLS":
      balls = end.n;
      break;
    case "INNINGS_END":
      balls = state.legalBallsLeftInnings;
      break;
    case "BATTER_OUT":
      balls = Math.min(24, state.legalBallsLeftInnings);
      break;
    case "MATCH_END":
      balls =
        state.legalBallsLeftInnings + (state.innings === 1 ? 120 : 0);
      break;
    case "OVER_END": {
      if (end.over < state.over) {
        balls = 0;
      } else if (fromOver !== undefined && fromOver > state.over) {
        balls = Math.max(0, (end.over - fromOver + 1) * 6);
      } else {
        balls =
          Math.max(0, 6 - state.legalBallsInOver) +
          Math.max(0, end.over - state.over) * 6;
      }
      balls = Math.min(balls, state.legalBallsLeftInnings);
      break;
    }
  }

  return Math.max(0, Math.floor(balls));
}

function runsBaseline(claim: Claim, state: MatchState): number {
  if (claim.countFrom !== "INNINGS_START") return 0;

  if (claim.measure === "RUNS_BAT") {
    return state.batterRuns[claim.filters.batter ?? ""] ?? 0;
  }

  if (claim.measure === "RUNS_TOTAL") {
    if (!claim.filters.battingTeam) return state.score;
    return claim.filters.battingTeam === state.battingTeam ? state.score : 0;
  }

  return 0;
}

/**
 * Explainable chance estimate at lock time. This is not a betting price and
 * never sees future deliveries — only the public MatchState.
 */
export function estimateChance(claim: Claim, state: MatchState): number {
  if (claim.measure === "MATCH_RESULT") return 0.5;
  if (typeof claim.target !== "number") return 0.5;

  const balls = windowLegalBalls(claim, state);

  if (claim.measure === "RUNS_BAT" || claim.measure === "RUNS_TOTAL") {
    const baseline = runsBaseline(claim, state);
    const need = claim.target - baseline;
    const mean = balls * (claim.measure === "RUNS_BAT" ? 1.1 : 1.35);
    const sigma = 1.7 * Math.sqrt(balls);
    return clampChance(normalTail(claim.comparator, need, mean, sigma));
  }

  const baseRate = PER_BALL_RATES[claim.measure];
  if (baseRate === undefined) return 0.5;

  let rate = baseRate;
  if (claim.measure === "WICKET") {
    if (claim.filters.bowler) rate *= 0.85;
    if (
      claim.filters.dismissedBatter &&
      claim.filters.dismissedBatter !== state.striker
    ) {
      rate *= 0.15;
    }
  }

  return clampChance(
    binomialTail(balls, rate, claim.comparator, claim.target),
  );
}

export function boldnessForChance(chance: number): Boldness {
  if (chance < 0.25) return "Moonshot";
  if (chance <= 0.6) return "Spicy";
  return "Safe";
}
