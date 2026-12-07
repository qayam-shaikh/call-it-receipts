import type {
  BallEvent,
  Claim,
  MatchMeta,
  MatchState,
  Wicket,
} from "../types";

export const META: MatchMeta = {
  id: "1298150",
  title: "India vs Pakistan · ICC Men's T20 World Cup",
  venue: "Melbourne Cricket Ground",
  date: "2022-10-23",
  teams: ["Pakistan", "India"],
  rosters: {
    Pakistan: [
      "Mohammad Rizwan",
      "Babar Azam",
      "Shan Masood",
      "Iftikhar Ahmed",
      "Shadab Khan",
      "Haider Ali",
      "Mohammad Nawaz",
      "Asif Ali",
      "Shaheen Shah Afridi",
      "Haris Rauf",
      "Naseem Shah",
    ],
    India: [
      "KL Rahul",
      "RG Sharma",
      "V Kohli",
      "SA Yadav",
      "AR Patel",
      "HH Pandya",
      "KD Karthik",
      "R Ashwin",
      "Mohammed Shami",
      "B Kumar",
      "Arshdeep Singh",
    ],
  },
  winner: "India",
  resultText: "India won by 4 wickets",
  target: 160,
};

const CREDITED_KINDS = new Set([
  "bowled",
  "caught",
  "lbw",
  "stumped",
  "caught and bowled",
  "hit wicket",
]);

const RETIRED_KINDS = new Set(["retired hurt", "retired not out"]);

export interface WicketSpec {
  playerOut: string;
  kind: string;
  creditedToBowler?: boolean;
  fielders?: string[];
}

export interface BallSpec {
  batter?: string;
  nonStriker?: string;
  bowler?: string;
  runsBat?: number;
  runsExtras?: number;
  extrasType?: BallEvent["extrasType"];
  /** Set for a four/six that was run rather than hit to the rope. */
  nonBoundary?: boolean;
  wicket?: WicketSpec | null;
}

export interface InningsSpec {
  innings: 1 | 2;
  battingTeam: string;
  bowlingTeam: string;
  overs: BallSpec[][];
}

function isRetired(kind: string): boolean {
  return RETIRED_KINDS.has(kind.toLowerCase());
}

function buildWicket(spec: WicketSpec): Wicket {
  return {
    playerOut: spec.playerOut,
    kind: spec.kind,
    creditedToBowler:
      spec.creditedToBowler ?? CREDITED_KINDS.has(spec.kind.toLowerCase()),
    fielders: spec.fielders ?? [],
  };
}

/**
 * Build a hand-crafted match feed. The builder fills every derived field
 * (legal, isBoundary, isDot, scoreAfter, ...) so tests only describe the
 * deliveries they care about.
 */
export function buildEvents(innings: InningsSpec[]): BallEvent[] {
  const events: BallEvent[] = [];
  let idx = 0;

  for (const inningsSpec of innings) {
    let score = 0;
    let wickets = 0;
    const defaultBatter =
      inningsSpec.battingTeam === "India" ? "V Kohli" : "Babar Azam";
    const defaultNonStriker =
      inningsSpec.battingTeam === "India" ? "HH Pandya" : "Mohammad Rizwan";
    const defaultBowler =
      inningsSpec.bowlingTeam === "India" ? "B Kumar" : "Haris Rauf";

    inningsSpec.overs.forEach((deliveries, overIndex) => {
      let legalBalls = 0;

      deliveries.forEach((spec, deliveryIndex) => {
        const extrasType = spec.extrasType ?? null;
        const legal = extrasType !== "wides" && extrasType !== "noballs";
        if (legal) legalBalls += 1;

        const runsBat = spec.runsBat ?? 0;
        const runsExtras = spec.runsExtras ?? (extrasType ? 1 : 0);
        const runsTotal = runsBat + runsExtras;
        const isBoundary =
          !spec.nonBoundary && (runsBat === 4 || runsBat === 6);
        const wicket = spec.wicket ? buildWicket(spec.wicket) : null;
        if (wicket && !isRetired(wicket.kind)) wickets += 1;
        score += runsTotal;

        events.push({
          idx,
          innings: inningsSpec.innings,
          over: overIndex + 1,
          ball: deliveryIndex + 1,
          legal,
          legalBallsInOverAfter: legalBalls,
          isLastOfOver: deliveryIndex === deliveries.length - 1,
          isLastOfInnings: false,
          battingTeam: inningsSpec.battingTeam,
          bowlingTeam: inningsSpec.bowlingTeam,
          batter: spec.batter ?? defaultBatter,
          nonStriker: spec.nonStriker ?? defaultNonStriker,
          bowler: spec.bowler ?? defaultBowler,
          runsBat,
          runsExtras,
          runsTotal,
          extrasType,
          isBoundary,
          isFour: isBoundary && runsBat === 4,
          isSix: isBoundary && runsBat === 6,
          isDot: legal && runsTotal === 0,
          wicket,
          scoreAfter: score,
          wicketsAfter: wickets,
        });

        idx += 1;
      });
    });

    if (events.length > 0) {
      events[events.length - 1].isLastOfInnings = true;
    }
  }

  return events;
}

export function overStart(
  events: readonly BallEvent[],
  innings: 1 | 2,
  over: number,
): number {
  const index = events.findIndex(
    (event) => event.innings === innings && event.over === over,
  );
  return index === -1 ? events.length : index;
}

export function makeState(partial: Partial<MatchState> = {}): MatchState {
  return {
    innings: 2,
    over: 14,
    legalBallsInOver: 3,
    score: 128,
    wickets: 3,
    battingTeam: "India",
    bowlingTeam: "Pakistan",
    striker: "V Kohli",
    nonStriker: "HH Pandya",
    bowler: "Haris Rauf",
    target: 160,
    legalBallsLeftInnings: 39,
    batterRuns: { "V Kohli": 40, "HH Pandya": 20 },
    last12: [],
    roster: META.rosters,
    ...partial,
  };
}

export function makeClaim(
  partial: Partial<Claim> &
    Pick<Claim, "measure" | "comparator" | "target" | "window">,
): Claim {
  return {
    filters: {},
    countFrom: "LOCK",
    ...partial,
  };
}

export function dots(count: number, spec: BallSpec = {}): BallSpec[] {
  return Array.from({ length: count }, () => ({ ...spec }));
}
