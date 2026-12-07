import match from "../../data/match.json" with { type: "json" };
import type { MatchMeta } from "../engine/types";

/**
 * Server-side match metadata. The full event feed stays out of the AI prompt:
 * only the derived MatchState is sent to the model.
 */
export const MATCH_META = match.meta as unknown as MatchMeta;
