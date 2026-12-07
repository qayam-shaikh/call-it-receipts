import { z } from "zod";
import { claimSchema } from "../engine/schema";
import type { MatchMeta, MatchState } from "../engine/types";

export const MAX_PARSE_TEXT_LENGTH = 200;
export const MAX_PARSE_BODY_CHARS = 20_000;

/**
 * Parse text is human input: strip control characters, collapse whitespace and
 * trim before enforcing the 3..200 character contract.
 */
export function normalizeText(value: string): string {
  return value
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Keep model-written copy inside the lengths promised in DESIGN.md §10.2.
 * Long copy is clipped on a word boundary rather than failing a whole call.
 */
export function clipCopy(value: string, max: number): string {
  const clean = normalizeText(value);
  if (clean.length <= max) return clean;

  const cut = clean.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(" ");
  const body = lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut;
  return `${body.trimEnd()}…`;
}

const shortCopy = (max: number) =>
  z
    .string()
    .max(2_000)
    .transform((value) => clipCopy(value, max))
    .pipe(z.string().min(1));

const callTextSchema = z
  .string()
  .max(MAX_PARSE_BODY_CHARS)
  .transform(normalizeText)
  .pipe(
    z
      .string()
      .min(3, "Write at least 3 characters.")
      .max(
        MAX_PARSE_TEXT_LENGTH,
        `Keep the call under ${MAX_PARSE_TEXT_LENGTH} characters.`,
      ),
  );

const teamNameSchema = z.string().min(1).max(80);
const playerNameSchema = z.string().min(1).max(80);

export const matchStateSchema = z
  .object({
    innings: z.union([z.literal(1), z.literal(2)]),
    over: z.number().int().min(1).max(20),
    legalBallsInOver: z.number().int().min(0).max(6),
    score: z.number().int().nonnegative(),
    wickets: z.number().int().min(0).max(10),
    battingTeam: teamNameSchema,
    bowlingTeam: teamNameSchema,
    striker: playerNameSchema,
    nonStriker: playerNameSchema,
    bowler: playerNameSchema,
    target: z.number().int().positive().optional(),
    legalBallsLeftInnings: z.number().int().min(0).max(120),
    batterRuns: z.record(
      z.string().min(1),
      z.number().int().nonnegative(),
    ),
    last12: z
      .array(z.object({ label: z.string().min(1).max(16) }))
      .max(12),
    roster: z.record(
      z.string().min(1),
      z.array(playerNameSchema).min(1),
    ),
  })
  .superRefine((state, ctx) => {
    if (state.battingTeam === state.bowlingTeam) {
      ctx.addIssue({
        code: "custom",
        path: ["battingTeam"],
        message: "Batting and bowling teams must differ.",
      });
    }
    if (state.striker === state.nonStriker) {
      ctx.addIssue({
        code: "custom",
        path: ["nonStriker"],
        message: "Striker and non-striker must differ.",
      });
    }
  });

export const parseRequestSchema = z.object({
  text: callTextSchema,
  state: matchStateSchema,
});

export const submitClaimArgsSchema = z.object({
  claim: claimSchema,
  interpretation: shortCopy(140),
  confidence: z.number().min(0).max(1),
  assumptions: z
    .array(shortCopy(160))
    .max(3)
    .default([]),
});

export const rejectClaimArgsSchema = z.object({
  reason: z.enum(["UNVERIFIABLE", "AMBIGUOUS", "PAST_EVENT", "OFF_TOPIC"]),
  message: shortCopy(120),
  suggestions: z.array(shortCopy(120)).max(3).default([]),
});

export function formatZodError(error: z.ZodError): string {
  return error.issues
    .map((issue) =>
      issue.path.length > 0
        ? `${issue.path.join(".")}: ${issue.message}`
        : issue.message,
    )
    .join("; ");
}

function sameStringSet(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const set = new Set(a);
  return set.size === a.length && b.every((item) => set.has(item));
}

/**
 * The client supplies MatchState. Reject a state whose teams, roster or
 * identity fields do not belong to this match before it reaches the model.
 */
export function stateMatchesMeta(state: MatchState, meta: MatchMeta): boolean {
  const teams = new Set(meta.teams);
  if (!teams.has(state.battingTeam) || !teams.has(state.bowlingTeam)) {
    return false;
  }
  if (state.battingTeam === state.bowlingTeam) return false;

  if (Object.keys(state.roster).length !== Object.keys(meta.rosters).length) {
    return false;
  }
  for (const team of meta.teams) {
    const roster = state.roster[team];
    if (!roster || !sameStringSet(roster, meta.rosters[team])) return false;
  }

  const battingRoster = new Set(state.roster[state.battingTeam] ?? []);
  const bowlingRoster = new Set(state.roster[state.bowlingTeam] ?? []);
  if (!battingRoster.has(state.striker)) return false;
  if (!battingRoster.has(state.nonStriker)) return false;
  if (!bowlingRoster.has(state.bowler)) return false;

  if (state.innings === 2) {
    if (meta.target === undefined || state.target !== meta.target) return false;
  } else if (state.target !== undefined) {
    return false;
  }

  for (const name of Object.keys(state.batterRuns)) {
    if (!battingRoster.has(name)) return false;
  }

  return true;
}
