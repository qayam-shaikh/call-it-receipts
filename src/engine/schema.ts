import { z } from "zod";
import type { Claim, MatchMeta, MatchState } from "./types";

const measureSchema = z.enum([
  "WICKET",
  "BOUNDARY",
  "FOUR",
  "SIX",
  "DOT",
  "WIDE",
  "NO_BALL",
  "RUNS_BAT",
  "RUNS_TOTAL",
  "MATCH_RESULT",
]);

const comparatorSchema = z.enum([">=", ">", "<=", "<", "=="]);

const windowEndSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("OVER_END"),
    innings: z.union([z.literal(1), z.literal(2)]),
    over: z.number().int().min(1).max(20),
  }),
  z.object({
    type: z.literal("BALLS"),
    n: z.number().int().min(1).max(60),
  }),
  z.object({ type: z.literal("INNINGS_END") }),
  z.object({
    type: z.literal("BATTER_OUT"),
    batter: z.string().min(1),
  }),
  z.object({ type: z.literal("MATCH_END") }),
]);

export const claimSchema = z.object({
  measure: measureSchema,
  filters: z
    .object({
      bowler: z.string().min(1).optional(),
      batter: z.string().min(1).optional(),
      dismissedBatter: z.string().min(1).optional(),
      dismissalKinds: z.array(z.string().min(1)).max(10).optional(),
      battingTeam: z.string().min(1).optional(),
    })
    .default({}),
  comparator: comparatorSchema,
  target: z.union([
    z.number().int().nonnegative(),
    z.string().min(1),
  ]),
  window: z.object({
    end: windowEndSchema,
    fromOver: z.number().int().min(1).max(20).optional(),
  }),
  countFrom: z.enum(["LOCK", "INNINGS_START"]),
});

export type ClaimInput = z.input<typeof claimSchema>;
export type ClaimOutput = z.output<typeof claimSchema>;

export type ClaimValidation =
  | { ok: true; claim: Claim }
  | { ok: false; error: string };

function allPlayers(meta: MatchMeta): Set<string> {
  return new Set(Object.values(meta.rosters).flat());
}

function unknownPlayer(
  name: string | undefined,
  players: Set<string>,
  label: string,
): string | null {
  if (!name) return null;
  if (players.has(name)) return null;
  return `${label} "${name}" is not in the match roster. Use an exact roster name.`;
}

/**
 * T6: a call can only be settled by what happens in the innings it is locked
 * in, so players and the batting-team filter must be on the correct side NOW.
 * The one exception is an innings-1 call that runs to MATCH_END: the other
 * innings is still inside the window, so either side can still bat or bowl.
 * MATCH_RESULT ignores filters, so it is not checked here.
 */
function wrongSideError(
  claim: Claim,
  state: MatchState,
  meta: MatchMeta,
): string | null {
  if (claim.measure === "MATCH_RESULT") return null;
  const end = claim.window.end;
  if (state.innings === 1 && end.type === "MATCH_END") return null;

  const filters = claim.filters;
  const batting = new Set(meta.rosters[state.battingTeam] ?? []);
  const bowling = new Set(meta.rosters[state.bowlingTeam] ?? []);

  if (filters.battingTeam && filters.battingTeam !== state.battingTeam) {
    return `${filters.battingTeam} are not batting this innings — ${state.battingTeam} are.`;
  }
  if (filters.bowler && !bowling.has(filters.bowler)) {
    return `Bowler "${filters.bowler}" is not bowling this innings — ${state.bowlingTeam} are bowling.`;
  }
  if (filters.batter && !batting.has(filters.batter)) {
    return `Batter "${filters.batter}" is not batting this innings — ${state.battingTeam} are batting.`;
  }
  if (filters.dismissedBatter && !batting.has(filters.dismissedBatter)) {
    return `Dismissed batter "${filters.dismissedBatter}" is not batting this innings — ${state.battingTeam} are batting.`;
  }
  if (end.type === "BATTER_OUT" && !batting.has(end.batter)) {
    return `Window batter "${end.batter}" is not batting this innings — ${state.battingTeam} are batting.`;
  }
  return null;
}

function contextualError(
  claim: Claim,
  state: MatchState,
  meta: MatchMeta,
): string | null {
  const players = allPlayers(meta);
  const teams = new Set(meta.teams);
  const filters = claim.filters;
  const end = claim.window.end;

  if (state.legalBallsLeftInnings <= 0) {
    return "The match is over — there is nothing left to call.";
  }

  const playerError =
    unknownPlayer(filters.bowler, players, "Bowler") ??
    unknownPlayer(filters.batter, players, "Batter") ??
    unknownPlayer(filters.dismissedBatter, players, "Dismissed batter") ??
    (end.type === "BATTER_OUT"
      ? unknownPlayer(end.batter, players, "Window batter")
      : null);
  if (playerError) return playerError;

  if (filters.battingTeam && !teams.has(filters.battingTeam)) {
    return `Team "${filters.battingTeam}" is not in this match.`;
  }

  const sideError = wrongSideError(claim, state, meta);
  if (sideError) return sideError;

  if (claim.measure === "MATCH_RESULT") {
    if (claim.comparator !== "==") {
      return "A match-winner call must use the == comparator.";
    }
    if (typeof claim.target !== "string") {
      return "A match-winner call needs a team name as its target.";
    }
    if (!teams.has(claim.target)) {
      return `Team "${claim.target}" is not in this match.`;
    }
    if (end.type !== "MATCH_END") {
      return "A match-winner call must end at MATCH_END.";
    }
  } else {
    if (typeof claim.target !== "number") {
      return "This call needs a numeric target.";
    }
    if (claim.comparator === ">=" && claim.target === 0) {
      return "A >= 0 call is always true; pick a real target.";
    }
    if (claim.comparator === "<" && claim.target === 0) {
      return 'A "< 0" call can never come true; use "== 0" for "none" or pick a real target.';
    }
  }

  if (claim.measure === "RUNS_BAT" && !filters.batter) {
    return "A batter-runs call needs filters.batter.";
  }

  if (
    claim.countFrom === "INNINGS_START" &&
    claim.measure !== "RUNS_BAT" &&
    claim.measure !== "RUNS_TOTAL"
  ) {
    return "INNINGS_START only applies to RUNS_BAT or RUNS_TOTAL calls.";
  }

  if (end.type === "OVER_END") {
    if (end.innings !== state.innings) {
      return "An over window must stay in the current innings.";
    }
    if (end.over < state.over) {
      return "That over has already started; pick the current or a later over.";
    }
    if (end.over === state.over && state.legalBallsInOver >= 6) {
      return "No legal balls are left in this over — use the next over.";
    }
  }

  if (claim.window.fromOver !== undefined) {
    if (claim.window.fromOver < state.over) {
      return "fromOver cannot be before the current over.";
    }
    if (end.type === "OVER_END" && claim.window.fromOver > end.over) {
      return "fromOver must be at or before the window's end over.";
    }
  }

  return null;
}

function formatZodError(error: z.ZodError): string {
  return error.issues
    .map((issue) =>
      issue.path.length > 0
        ? `${issue.path.join(".")}: ${issue.message}`
        : issue.message,
    )
    .join("; ");
}

export function validateClaim(
  input: unknown,
  state: MatchState,
  meta: MatchMeta,
): ClaimValidation {
  const parsed = claimSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: formatZodError(parsed.error) };
  }

  const claim = parsed.data as Claim;
  const error = contextualError(claim, state, meta);
  if (error) return { ok: false, error };
  return { ok: true, claim };
}

/**
 * Full contextual schema for the AI route: structure + §7.1 rules.
 * Structural parse errors and contextual issues both come back as zod issues.
 */
export function claimSchemaForContext(state: MatchState, meta: MatchMeta) {
  return claimSchema.superRefine((claim, ctx) => {
    const error = contextualError(claim as Claim, state, meta);
    if (error) {
      ctx.addIssue({ code: "custom", message: error });
    }
  });
}
