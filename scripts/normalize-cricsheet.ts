import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

type ExtrasType = "wides" | "noballs" | "byes" | "legbyes" | "penalty" | null;

interface RawWicket {
  player_out: string;
  kind: string;
  fielders?: { name: string }[];
}

interface RawDelivery {
  batter: string;
  bowler: string;
  non_striker: string;
  runs: {
    batter: number;
    extras: number;
    total: number;
    non_boundary?: boolean;
  };
  extras?: Partial<
    Record<"wides" | "noballs" | "byes" | "legbyes" | "penalty", number>
  >;
  wickets?: RawWicket[];
}

interface RawOver {
  over: number;
  deliveries: RawDelivery[];
}

interface RawInnings {
  team: string;
  overs: RawOver[];
}

interface RawInfo {
  teams: string[];
  dates: string[];
  venue: string;
  city?: string;
  event?: { name?: string; match_number?: number; group?: string };
  outcome?: {
    winner?: string;
    by?: { runs?: number; wickets?: number };
    tie?: boolean;
    no_result?: boolean;
  };
  players: Record<string, string[]>;
  overs?: number;
  method?: string;
  regulation?: unknown;
}

interface RawMatch {
  info: RawInfo;
  innings: RawInnings[];
}

interface Wicket {
  playerOut: string;
  kind: string;
  creditedToBowler: boolean;
  fielders: string[];
}

interface BallEvent {
  idx: number;
  innings: 1 | 2;
  over: number;
  ball: number;
  legal: boolean;
  legalBallsInOverAfter: number;
  isLastOfOver: boolean;
  isLastOfInnings: boolean;
  battingTeam: string;
  bowlingTeam: string;
  batter: string;
  nonStriker: string;
  bowler: string;
  runsBat: number;
  runsExtras: number;
  runsTotal: number;
  extrasType: ExtrasType;
  isBoundary: boolean;
  isFour: boolean;
  isSix: boolean;
  isDot: boolean;
  wicket: Wicket | null;
  scoreAfter: number;
  wicketsAfter: number;
}

interface MatchMeta {
  id: string;
  title: string;
  venue: string;
  date: string;
  teams: [string, string];
  rosters: Record<string, string[]>;
  winner: string | null;
  resultText: string;
  target?: number;
}

interface NormalizedMatch {
  meta: MatchMeta;
  events: BallEvent[];
}

const MATCH_ID = "1298150";
const ROOT = process.cwd();
const RAW_PATH = resolve(ROOT, `data/raw/${MATCH_ID}.json`);
const OUT_PATH = resolve(ROOT, "data/match.json");
const MAX_OUTPUT_BYTES = 120 * 1024;

const CREDITED_KINDS = new Set([
  "bowled",
  "caught",
  "lbw",
  "stumped",
  "caught and bowled",
  "hit wicket",
]);

const warnings: string[] = [];

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    console.error(`\n✗ ${message}`);
    process.exit(1);
  }
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

function buildResultText(info: RawInfo): string {
  const outcome = info.outcome;
  if (!outcome?.winner) {
    return outcome?.tie ? "Match tied" : "No result";
  }
  if (outcome.by?.wickets != null) {
    return `${outcome.winner} won by ${plural(outcome.by.wickets, "wicket")}`;
  }
  if (outcome.by?.runs != null) {
    return `${outcome.winner} won by ${plural(outcome.by.runs, "run")}`;
  }
  return `${outcome.winner} won`;
}

let raw: RawMatch;
try {
  raw = JSON.parse(readFileSync(RAW_PATH, "utf8")) as RawMatch;
} catch (error) {
  console.error(`✗ Could not read ${RAW_PATH}`);
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}

const info = raw.info;

assert(
  Array.isArray(info.teams) && info.teams.length === 2,
  "match must have exactly two teams",
);
assert(
  Array.isArray(raw.innings) && raw.innings.length === 2,
  "match must have exactly two innings (no super over)",
);
assert(!info.method, "match must not have a DLS/rain method");
assert(!info.regulation, "match must not have a regulation override");
assert(!info.outcome?.tie, "match must not be tied");
assert(!info.outcome?.no_result, "match must have a result");
assert(Boolean(info.outcome?.winner), "match must have a winner");
assert(info.overs === 20, "match must be a 20-over match");
assert(
  info.players && Object.keys(info.players).length === 2,
  "match must have rosters for both teams",
);

const teams = info.teams as [string, string];
const events: BallEvent[] = [];
let nextIdx = 0;

for (const [inningsIndex, innings] of raw.innings.entries()) {
  const inningsNo = (inningsIndex + 1) as 1 | 2;
  const battingTeam = innings.team;
  const bowlingTeam = teams.find((team) => team !== battingTeam);
  assert(bowlingTeam, `bowling team not found for ${battingTeam}`);

  assert(
    Array.isArray(innings.overs) && innings.overs.length === 20,
    `innings ${inningsNo} must have 20 overs`,
  );

  let score = 0;
  let wickets = 0;
  let legalBalls = 0;
  let batRuns = 0;
  let extrasRuns = 0;
  const firstEventIdx = events.length;

  for (const over of innings.overs) {
    const overNo = over.over + 1;
    assert(
      over.deliveries.length > 0,
      `innings ${inningsNo} over ${overNo} has no deliveries`,
    );
    let legalBallsInOverAfter = 0;

    over.deliveries.forEach((delivery, deliveryIndex) => {
      const extras = delivery.extras ?? {};
      const legal = !(extras.wides || extras.noballs);
      if (legal) {
        legalBallsInOverAfter += 1;
        legalBalls += 1;
      }

      const runsBat = delivery.runs.batter ?? 0;
      const runsExtras = delivery.runs.extras ?? 0;
      const runsTotal = delivery.runs.total ?? runsBat + runsExtras;

      assert(
        runsTotal === runsBat + runsExtras,
        `runs mismatch at innings ${inningsNo} over ${overNo} delivery ${deliveryIndex + 1}`,
      );

      batRuns += runsBat;
      extrasRuns += runsExtras;
      score += runsTotal;

      const rawWicket = delivery.wickets?.[0] ?? null;
      if (delivery.wickets && delivery.wickets.length > 1) {
        warnings.push(
          `multiple wickets on innings ${inningsNo} over ${overNo} delivery ${deliveryIndex + 1}; kept the first (${rawWicket?.player_out ?? "unknown"})`,
        );
      }

      const isRetiredHurt =
        rawWicket?.kind.toLowerCase() === "retired hurt" ||
        rawWicket?.kind.toLowerCase() === "retired not out";
      if (rawWicket && !isRetiredHurt) {
        wickets += 1;
      }

      const extrasType: ExtrasType = extras.wides
        ? "wides"
        : extras.noballs
          ? "noballs"
          : extras.byes
            ? "byes"
            : extras.legbyes
              ? "legbyes"
              : extras.penalty
                ? "penalty"
                : null;

      const isBoundary =
        (runsBat === 4 || runsBat === 6) &&
        delivery.runs.non_boundary !== true;

      events.push({
        idx: nextIdx,
        innings: inningsNo,
        over: overNo,
        ball: deliveryIndex + 1,
        legal,
        legalBallsInOverAfter,
        isLastOfOver: deliveryIndex === over.deliveries.length - 1,
        isLastOfInnings: false,
        battingTeam,
        bowlingTeam,
        batter: delivery.batter,
        nonStriker: delivery.non_striker,
        bowler: delivery.bowler,
        runsBat,
        runsExtras,
        runsTotal,
        extrasType,
        isBoundary,
        isFour: isBoundary && runsBat === 4,
        isSix: isBoundary && runsBat === 6,
        isDot: legal && runsTotal === 0,
        wicket: rawWicket
          ? {
              playerOut: rawWicket.player_out,
              kind: rawWicket.kind,
              creditedToBowler: CREDITED_KINDS.has(
                rawWicket.kind.toLowerCase(),
              ),
              fielders: rawWicket.fielders?.map((fielder) => fielder.name) ?? [],
            }
          : null,
        scoreAfter: score,
        wicketsAfter: wickets,
      });

      nextIdx += 1;
    });

    assert(
      legalBallsInOverAfter === 6,
      `innings ${inningsNo} over ${overNo} has ${legalBallsInOverAfter} legal balls (expected 6)`,
    );
  }

  const lastIdx = events.length - 1;
  assert(
    lastIdx >= firstEventIdx,
    `innings ${inningsNo} has no deliveries after normalization`,
  );
  events[lastIdx].isLastOfInnings = true;

  assert(legalBalls === 120, `innings ${inningsNo} must have 120 legal balls`);
  assert(
    batRuns + extrasRuns === score,
    `innings ${inningsNo} run components do not add up`,
  );

  const inningsEvents = events.slice(firstEventIdx);
  const lastEvent = events[lastIdx];
  assert(
    lastEvent.scoreAfter === score,
    `innings ${inningsNo} final scoreAfter does not match the running total`,
  );
  assert(
    lastEvent.wicketsAfter === wickets,
    `innings ${inningsNo} final wicketsAfter does not match the wicket count`,
  );
  assert(
    inningsEvents.filter((event) => event.isLastOfInnings).length === 1,
    `innings ${inningsNo} must have exactly one isLastOfInnings marker`,
  );

  const lastOver = innings.overs[innings.overs.length - 1];
  assert(
    lastOver.over === 19,
    `innings ${inningsNo} must end in the 20th over`,
  );

  console.log(
    `Innings ${inningsNo} — ${battingTeam}: ${score}/${wickets} in 20.0 overs (${inningsEvents.length} deliveries, ${legalBalls} legal)`,
  );
  console.log(
    `  runs: bat ${batRuns} + extras ${extrasRuns} = ${score} ✓`,
  );
  console.log(`  wickets: ${wickets} ✓`);
}

const firstInningsLast = events.find(
  (event) => event.innings === 1 && event.isLastOfInnings,
);
assert(firstInningsLast, "first innings must have a last-of-innings event");

const resultText = buildResultText(info);
const meta: MatchMeta = {
  id: MATCH_ID,
  title: `${[...teams].sort().join(" vs ")} · ${info.event?.name ?? "T20"}`,
  venue: info.venue,
  date: info.dates[0],
  teams,
  rosters: info.players,
  winner: info.outcome?.winner ?? null,
  resultText,
  target: firstInningsLast.scoreAfter + 1,
};

assert(meta.target !== undefined, "target must be defined");
assert(
  meta.target === firstInningsLast.scoreAfter + 1,
  "target must be first innings total plus one",
);

const normalized: NormalizedMatch = { meta, events };
mkdirSync(resolve(ROOT, "data"), { recursive: true });
writeFileSync(OUT_PATH, JSON.stringify(normalized));

events.forEach((event, index) => {
  assert(event.idx === index, `event idx must be contiguous at index ${index}`);
  assert(
    event.legalBallsInOverAfter >= 0 && event.legalBallsInOverAfter <= 6,
    `legalBallsInOverAfter out of range at idx ${index}`,
  );
});

const outputBytes = statSync(OUT_PATH).size;
assert(
  outputBytes < MAX_OUTPUT_BYTES,
  `data/match.json is ${Math.round(outputBytes / 1024)} KB; target is under 120 KB`,
);

console.log("");
console.log(
  `Match: ${meta.title} · ${meta.venue} · ${meta.date} · ${meta.resultText}`,
);
console.log("Checks:");
console.log("  ✓ exactly two innings (no super over)");
console.log("  ✓ 20 overs and 120 legal balls in each innings");
console.log("  ✓ no DLS / rain method");
console.log(`  ✓ winner present: ${meta.winner}`);
console.log("  ✓ per-innings runs: bat + extras = total");
console.log("  ✓ per-innings wickets match wicket events (excl. retired hurt)");
console.log("  ✓ exactly one isLastOfInnings per innings");
console.log(
  `  ✓ ${events.length} events with contiguous idx 0..${events.length - 1}`,
);
console.log("  ✓ legalBallsInOverAfter within 0..6");
console.log(
  `  ✓ data/match.json ${(outputBytes / 1024).toFixed(1)} KB (< 120 KB)`,
);
if (warnings.length > 0) {
  console.log("");
  console.log("Warnings:");
  warnings.forEach((warning) => console.log(`  ! ${warning}`));
}
console.log("");
console.log("All sanity checks passed.");
