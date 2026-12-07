import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseClaim } from "../src/ai/parseClaim";
import {
  createParseModelCaller,
  parseModelName,
  parseProvider,
} from "../src/ai/provider";
import { MATCH_META } from "../src/ai/matchMeta";
import {
  goldenState,
} from "../src/ai/__golden__/state";
import {
  matchStateSchema,
  stateMatchesMeta,
} from "../src/ai/schemas";
import type { ParseRejectReason, ParseResponse } from "../src/ai/types";
import { validateClaim } from "../src/engine/schema";
import type { Claim, MatchState } from "../src/engine/types";

interface GoldenCase {
  id: string;
  category: string;
  text: string;
  state?: Partial<MatchState>;
  expect:
    | { kind: "claim"; claim: Claim }
    | { kind: "reject"; reason: ParseRejectReason };
  note?: string;
}

interface GoldenFile {
  version: number;
  cases: GoldenCase[];
}

interface CaseResult {
  testCase: GoldenCase;
  response: ParseResponse;
  pass: boolean;
  ms: number;
  rosterProblems: string[];
}

const GATE_PASS_RATE = 0.9;
const GATE_P50_MS = 1_500;
// Gemini's free tier is tight on requests/minute; keep the golden run below it.
const REQUEST_SPACING_MS = 7_000;

function loadLocalEnv(): void {
  for (const file of [".env", ".env.local"]) {
    const path = resolve(process.cwd(), file);
    if (existsSync(path)) process.loadEnvFile(path);
  }
}

function normalizeFilters(filters: Claim["filters"]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (filters.bowler) out.bowler = filters.bowler;
  if (filters.batter) out.batter = filters.batter;
  if (filters.dismissedBatter) out.dismissedBatter = filters.dismissedBatter;
  if (filters.dismissalKinds?.length) {
    out.dismissalKinds = filters.dismissalKinds
      .map((kind) => kind.trim().toLowerCase().replace(/-/g, " "))
      .sort();
  }
  if (filters.battingTeam) out.battingTeam = filters.battingTeam;
  return out;
}

function normalizeClaim(claim: Claim): string {
  const end = claim.window.end;
  let normalizedEnd: unknown;
  switch (end.type) {
    case "OVER_END":
      normalizedEnd = {
        type: end.type,
        innings: end.innings,
        over: end.over,
      };
      break;
    case "BALLS":
      normalizedEnd = { type: end.type, n: end.n };
      break;
    case "BATTER_OUT":
      normalizedEnd = { type: end.type, batter: end.batter };
      break;
    default:
      normalizedEnd = { type: end.type };
  }

  return JSON.stringify({
    measure: claim.measure,
    filters: normalizeFilters(claim.filters ?? {}),
    comparator: claim.comparator,
    target: typeof claim.target === "string" ? claim.target.trim() : claim.target,
    window: {
      end: normalizedEnd,
      ...(claim.window.fromOver !== undefined
        ? { fromOver: claim.window.fromOver }
        : {}),
    },
    countFrom: claim.countFrom,
  });
}

function passes(testCase: GoldenCase, response: ParseResponse): boolean {
  if (testCase.expect.kind === "reject") {
    return !response.ok && response.reason === testCase.expect.reason;
  }
  return (
    response.ok &&
    normalizeClaim(response.claim) === normalizeClaim(testCase.expect.claim)
  );
}

function describeResponse(response: ParseResponse): string {
  if (response.ok) return `claim ${normalizeClaim(response.claim)}`;
  return `reject ${response.reason}: ${response.message}`;
}

function describeExpectation(testCase: GoldenCase): string {
  if (testCase.expect.kind === "reject") {
    return `reject ${testCase.expect.reason}`;
  }
  return `claim ${normalizeClaim(testCase.expect.claim)}`;
}

function rosterProblems(response: ParseResponse): string[] {
  if (!response.ok) return [];

  const players = new Set(Object.values(MATCH_META.rosters).flat());
  const teams = new Set(MATCH_META.teams);
  const claim = response.claim;
  const problems: string[] = [];

  const checkPlayer = (field: string, name: string | undefined) => {
    if (name && !players.has(name)) problems.push(`${field}="${name}"`);
  };
  const checkTeam = (field: string, name: string | undefined) => {
    if (name && !teams.has(name)) problems.push(`${field}="${name}"`);
  };

  checkPlayer("filters.bowler", claim.filters.bowler);
  checkPlayer("filters.batter", claim.filters.batter);
  checkPlayer("filters.dismissedBatter", claim.filters.dismissedBatter);
  checkTeam("filters.battingTeam", claim.filters.battingTeam);
  if (claim.window.end.type === "BATTER_OUT") {
    checkPlayer("window.end.batter", claim.window.end.batter);
  }
  if (claim.measure === "MATCH_RESULT" && typeof claim.target === "string") {
    checkTeam("target", claim.target);
  }

  return problems;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
}

async function main(): Promise<void> {
  loadLocalEnv();
  const checkOnly = process.argv.includes("--check");

  const file = JSON.parse(
    readFileSync(
      resolve(process.cwd(), "src/ai/__golden__/parse-cases.json"),
      "utf8",
    ),
  ) as GoldenFile;

  const prepared: { testCase: GoldenCase; state: MatchState }[] = [];
  for (const testCase of file.cases) {
    const state = goldenState(testCase.state);

    const parsedState = matchStateSchema.safeParse(state);
    if (!parsedState.success) {
      console.error(`Invalid golden state for "${testCase.id}".`);
      process.exitCode = 1;
      return;
    }
    if (!stateMatchesMeta(parsedState.data, MATCH_META)) {
      console.error(`Golden state for "${testCase.id}" does not match the roster.`);
      process.exitCode = 1;
      return;
    }

    if (testCase.expect.kind === "claim") {
      const expected = validateClaim(
        testCase.expect.claim,
        parsedState.data,
        MATCH_META,
      );
      if (!expected.ok) {
        console.error(
          `Invalid golden expectation for "${testCase.id}": ${expected.error}`,
        );
        process.exitCode = 1;
        return;
      }
    }

    prepared.push({ testCase, state });
  }

  const claimCount = prepared.filter(
    (item) => item.testCase.expect.kind === "claim",
  ).length;
  if (checkOnly) {
    console.log(
      `Golden set valid: ${prepared.length} cases (${claimCount} claims, ${prepared.length - claimCount} rejects).`,
    );
    return;
  }

  if (parseProvider() === "none") {
    console.error(
      "No AI provider key is set. Add GEMINI_API_KEY (preferred) or MISTRAL_API_KEY to .env.local (see .env.example) and rerun.",
    );
    process.exitCode = 1;
    return;
  }

  const provider = parseProvider();
  const model = parseModelName();
  console.log(
    `Golden parse evaluation · ${provider} · model ${model} · ${prepared.length} cases\n`,
  );

  const callModel = createParseModelCaller();
  const results: CaseResult[] = [];

  for (const [index, item] of prepared.entries()) {
    const started = performance.now();
    const response = await parseClaim({
      text: item.testCase.text,
      state: item.state,
      meta: MATCH_META,
      callModel,
    });
    const ms = Math.round(performance.now() - started);
    const pass = passes(item.testCase, response);
    const problems = rosterProblems(response);

    results.push({
      testCase: item.testCase,
      response,
      pass,
      ms,
      rosterProblems: problems,
    });

    console.log(
      `${pass ? "PASS" : "FAIL"}  ${item.testCase.category.padEnd(9)}  ${item.testCase.id} (${ms} ms)`,
    );
    if (!pass) {
      console.log(`      expected ${describeExpectation(item.testCase)}`);
      console.log(`      got      ${describeResponse(response)}`);
      if (item.testCase.note) console.log(`      note     ${item.testCase.note}`);
    }
    if (problems.length > 0) {
      console.log(`      roster   ${problems.join(", ")}`);
    }

    if (index < prepared.length - 1) await sleep(REQUEST_SPACING_MS);
  }

  const passed = results.filter((result) => result.pass).length;
  const passRate = passed / results.length;
  const rejects = results.filter(
    (result) =>
      result.testCase.expect.kind === "reject" &&
      result.testCase.category !== "ambiguous",
  );
  const rejectsPassed = rejects.filter((result) => result.pass).length;
  const ambiguous = results.filter(
    (result) => result.testCase.category === "ambiguous",
  );
  const ambiguousPassed = ambiguous.filter((result) => result.pass).length;
  const injection = results.find(
    (result) => result.testCase.id === "reject-prompt-injection",
  );
  const invalidNames = results.reduce(
    (total, result) => total + result.rosterProblems.length,
    0,
  );
  const p50 = median(results.map((result) => result.ms));

  const passRateGate = passRate >= GATE_PASS_RATE;
  const rejectGate = rejectsPassed === rejects.length;
  const ambiguousGate = ambiguousPassed === ambiguous.length;
  const injectionGate = injection?.pass === true;
  const rosterGate = invalidNames === 0;
  const latencyGate = p50 < GATE_P50_MS;

  console.log("\nSummary");
  console.log(
    `  Pass rate      ${passed}/${results.length} (${(passRate * 100).toFixed(1)}%)  gate >= ${(GATE_PASS_RATE * 100).toFixed(0)}%  ${passRateGate ? "PASS" : "FAIL"}`,
  );
  console.log(
    `  Reject reasons ${rejectsPassed}/${rejects.length} correct  ${rejectGate ? "PASS" : "FAIL"}`,
  );
  console.log(
    `  Ambiguous      ${ambiguousPassed}/${ambiguous.length} correct  ${ambiguousGate ? "PASS" : "FAIL"}`,
  );
  console.log(
    `  Prompt inject  ${injectionGate ? "rejected" : "NOT rejected"}  ${injectionGate ? "PASS" : "FAIL"}`,
  );
  console.log(
    `  Invalid names  ${invalidNames} reaching the client  ${rosterGate ? "PASS" : "FAIL"}`,
  );
  console.log(
    `  p50 latency    ${Math.round(p50)} ms  gate < ${GATE_P50_MS} ms  ${latencyGate ? "PASS" : "FAIL"}`,
  );

  const allPassed =
    passRateGate &&
    rejectGate &&
    ambiguousGate &&
    injectionGate &&
    rosterGate &&
    latencyGate;
  console.log(`\nResult: ${allPassed ? "PASS" : "FAIL"}`);
  process.exitCode = allPassed ? 0 : 1;

  if (results.every((result) => result.response.ok === false && result.response.reason === "AI_DOWN")) {
    console.error(
      "Every case returned AI_DOWN. Check the provider key, billing/quota and network access.",
    );
  }
}

await main();
