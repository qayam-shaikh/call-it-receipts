export type Measure =
  | "WICKET"
  | "BOUNDARY"
  | "FOUR"
  | "SIX"
  | "DOT"
  | "WIDE"
  | "NO_BALL"
  | "RUNS_BAT"
  | "RUNS_TOTAL"
  | "MATCH_RESULT";

export type Comparator = ">=" | ">" | "<=" | "<" | "==";

export type WindowEnd =
  | { type: "OVER_END"; innings: 1 | 2; over: number }
  | { type: "BALLS"; n: number }
  | { type: "INNINGS_END" }
  | { type: "BATTER_OUT"; batter: string }
  | { type: "MATCH_END" };

export type CountFrom = "LOCK" | "INNINGS_START";

export type Boldness = "Safe" | "Spicy" | "Moonshot";

export interface ClaimFilters {
  bowler?: string;
  batter?: string;
  dismissedBatter?: string;
  dismissalKinds?: string[];
  battingTeam?: string;
}

export interface Claim {
  measure: Measure;
  filters: ClaimFilters;
  comparator: Comparator;
  target: number | string;
  window: { end: WindowEnd; fromOver?: number };
  countFrom: CountFrom;
}

export interface Wicket {
  playerOut: string;
  kind: string;
  creditedToBowler: boolean;
  fielders: string[];
}

export interface BallEvent {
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
  extrasType: "wides" | "noballs" | "byes" | "legbyes" | "penalty" | null;
  isBoundary: boolean;
  isFour: boolean;
  isSix: boolean;
  isDot: boolean;
  wicket: Wicket | null;
  scoreAfter: number;
  wicketsAfter: number;
}

export interface MatchMeta {
  id: string;
  title: string;
  venue: string;
  date: string;
  teams: [string, string];
  rosters: Record<string, string[]>;
  winner: string | null;
  resultText: string;
  target?: number;
  aliases?: Record<string, string[]>;
}

export interface MatchState {
  innings: 1 | 2;
  over: number;
  legalBallsInOver: number;
  score: number;
  wickets: number;
  battingTeam: string;
  bowlingTeam: string;
  striker: string;
  nonStriker: string;
  bowler: string;
  target?: number;
  legalBallsLeftInnings: number;
  batterRuns: Record<string, number>;
  last12: { label: string }[];
  roster: Record<string, string[]>;
}

export interface EvalState {
  status: "PENDING" | "WON" | "LOST" | "VOID";
  value: number;
  windowClosed: boolean;
  resolvedAtIdx?: number;
  earlyByBalls?: number;
  nearMissBy?: number;
  progress: {
    legalBallsUsed: number;
    legalBallsTotal?: number;
  };
}

export interface MatchFeed {
  meta: MatchMeta;
  deliveredCount(): number;
  events(): readonly BallEvent[];
  subscribe(cb: () => void): () => void;
}

export interface Profile {
  callIQ: number;
  streak: number;
  bestStreak: number;
  won: number;
  lost: number;
  void: number;
  iqHistory: number[];
  userId?: string;
  roomId?: string;
}

export interface Call {
  id: string;
  rawText: string;
  claim: Claim;
  interpretation: string;
  lock: {
    cursor: number;
    innings: 1 | 2;
    over: number;
    ball: number;
    scoreText: string;
  };
  chance: number;
  boldness: Boldness;
  eval: EvalState;
  iqDelta?: number;
  /** Call IQ after this call was scored (the receipt shows `+20 -> 120`). */
  iqAfter?: number;
  streakAfter?: number;
  /** Over.ball the call resolved on, e.g. "16.6". */
  settledText?: string;
  caption?: string;
  captionSource?: "ai" | "fallback";
  tone: "hype" | "roast" | "analyst";
  lang: "en" | "hinglish";
  receiptNo?: number;
  createdAt: string;
  userId?: string;
  roomId?: string;
}

export interface Settings {
  huddleMode: boolean;
  speed: 1 | 2 | 4;
  defaultLang: "en" | "hinglish";
}
