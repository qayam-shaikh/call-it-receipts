import type { EvalState, Profile } from "./types";

export type ResolvedStatus = Exclude<EvalState["status"], "PENDING">;

export const IQ_START = 100;
export const IQ_MIN = 40;
export const IQ_MAX = 200;

export function createInitialProfile(): Profile {
  return {
    callIQ: IQ_START,
    streak: 0,
    bestStreak: 0,
    won: 0,
    lost: 0,
    void: 0,
    iqHistory: [IQ_START],
  };
}

export function clampIq(iq: number): number {
  return Math.min(IQ_MAX, Math.max(IQ_MIN, iq));
}

export function iqDeltaFor(status: ResolvedStatus, chance: number): number {
  if (status === "VOID") return 0;
  const outcome = status === "WON" ? 1 : 0;
  return Math.round(30 * (outcome - chance));
}

export interface ApplyResult {
  profile: Profile;
  iqDelta: number;
  streakAfter: number;
}

export function applyResult(
  profile: Profile,
  status: ResolvedStatus,
  chance: number,
): ApplyResult {
  const iqDelta = iqDeltaFor(status, chance);
  const next: Profile = {
    ...profile,
    iqHistory: [...profile.iqHistory],
  };

  if (status === "WON") {
    next.won += 1;
    next.streak += 1;
    next.bestStreak = Math.max(next.bestStreak, next.streak);
  } else if (status === "LOST") {
    next.lost += 1;
    next.streak = 0;
  } else {
    next.void += 1;
  }

  next.callIQ = clampIq(profile.callIQ + iqDelta);
  next.iqHistory.push(next.callIQ);

  return {
    profile: next,
    iqDelta,
    streakAfter: next.streak,
  };
}

export function iqTitle(iq: number): string {
  if (iq < 85) return "Tailender";
  if (iq < 100) return "Nightwatchman";
  if (iq < 115) return "Middle Order";
  if (iq < 135) return "Opener";
  if (iq < 160) return "Finisher";
  return "Match Oracle";
}

export function winRate(profile: Profile): number {
  const decided = profile.won + profile.lost;
  if (decided === 0) return 0;
  return profile.won / decided;
}
