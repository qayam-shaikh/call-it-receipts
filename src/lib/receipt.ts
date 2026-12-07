import { CAPTION_BLOCKLIST } from "../ai/captionPrompt";
import type { BallEvent, Call, EvalState } from "../engine/types";

/** Pure receipt helpers (DESIGN §12). No DOM, no clock, no randomness. */

export const DEFAULT_SITE_URL = "https://call-it-receipts.vercel.app";
export const SHARE_FALLBACK_LINE = "Call it. Lock it. Get the receipt.";

/** "India" -> "IND", "Sri Lanka" -> "SL", "New Zealand" -> "NZ". */
export function teamCode(team: string): string {
  const words = team.split(/\s+/).filter(Boolean);
  if (words.length > 1) {
    return words.map((word) => word[0]).join("").toUpperCase();
  }
  return team.replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase();
}

/** "IND 128/3": what the receipt shows next to LOCKED. */
export function lockScoreLabel(
  team: string,
  score: number,
  wickets: number,
): string {
  return `${teamCode(team)} ${score}/${wickets}`;
}

/** Over.ball the call settled on, e.g. "16.6". */
export function settledLabel(
  event: Pick<BallEvent, "over" | "legalBallsInOverAfter">,
): string {
  return `${event.over}.${event.legalBallsInOverAfter}`;
}

export type StampTone = "won" | "lost" | "void";

type StampInput = Pick<EvalState, "status" | "earlyByBalls" | "nearMissBy">;

/** DESIGN §12.1 stamp wording, with "1 BALL EARLY" / "N BALLS EARLY". */
export function stampText(evalState: StampInput): string {
  switch (evalState.status) {
    case "WON": {
      const early = evalState.earlyByBalls;
      if (early === undefined || early < 1) return "CALLED IT";
      return `CALLED IT · ${early} ${early === 1 ? "BALL" : "BALLS"} EARLY`;
    }
    case "LOST":
      return evalState.nearMissBy !== undefined ? "SO CLOSE" : "NOT QUITE";
    case "VOID":
      return "VOID";
    default:
      return "PENDING";
  }
}

/** Green for WON, red for LOST (including a near miss), grey otherwise. */
export function stampTone(status: EvalState["status"]): StampTone {
  if (status === "WON") return "won";
  if (status === "LOST") return "lost";
  return "void";
}

/** "+20 → 120". Null for a receipt printed before these fields existed. */
export function iqLine(
  call: Pick<Call, "iqDelta" | "iqAfter">,
): string | null {
  if (call.iqAfter === undefined) return null;
  const delta = call.iqDelta ?? 0;
  const change = delta > 0 ? `+${delta}` : delta < 0 ? `-${Math.abs(delta)}` : "±0";
  return `${change} → ${call.iqAfter}`;
}

/** "x3". Null for a receipt printed before streaks were stored. */
export function streakLine(call: Pick<Call, "streakAfter">): string | null {
  return call.streakAfter === undefined ? null : `x${call.streakAfter}`;
}

/** "#0007", or "#----" when a legacy receipt has no number. */
export function receiptNumber(receiptNo: number | undefined): string {
  if (receiptNo === undefined) return "#----";
  return `#${String(receiptNo).padStart(4, "0")}`;
}

/**
 * Decorative barcode: the same receipt id always gives the same bars.
 * FNV-1a hash of the id seeds a small PRNG (mulberry32); widths are 1 to 3 px.
 */
export function barcodeBars(seed: string, count = 44): number[] {
  let hash = 0x811c9dc5;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }

  let state = hash;
  const bars: number[] = [];
  for (let index = 0; index < count; index += 1) {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    bars.push(1 + (((mixed ^ (mixed >>> 14)) >>> 0) % 3));
  }
  return bars;
}

/** "https://call-it-receipts.vercel.app/" -> "call-it-receipts.vercel.app". */
export function siteHost(url: string | undefined = DEFAULT_SITE_URL): string {
  const host = url.trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  return host || siteHost(DEFAULT_SITE_URL);
}

function siteHref(url: string | undefined): string {
  return `https://${siteHost(url)}`;
}

/** Share text never carries forbidden vocabulary (§10.6, §12.2). */
export function safeShareCaption(caption: string): string {
  const text = caption.trim();
  if (!text || CAPTION_BLOCKLIST.test(text)) return SHARE_FALLBACK_LINE;
  return text;
}

export function shareText(caption: string, siteUrl?: string): string {
  return `${safeShareCaption(caption)}\n${siteHref(siteUrl)}`;
}

export function whatsappUrl(caption: string, siteUrl?: string): string {
  return `https://wa.me/?text=${encodeURIComponent(shareText(caption, siteUrl))}`;
}

/** aria-live text (DESIGN 11.7): "Call resolved: won, 4 balls early." */
export function resolvedAnnouncement(evalState: StampInput): string {
  switch (evalState.status) {
    case "WON": {
      const early = evalState.earlyByBalls;
      if (early === undefined || early < 1) return "Call resolved: won.";
      return `Call resolved: won, ${early} ${early === 1 ? "ball" : "balls"} early.`;
    }
    case "LOST":
      return evalState.nearMissBy !== undefined
        ? `Call resolved: lost, so close, missed by ${evalState.nearMissBy}.`
        : "Call resolved: lost.";
    case "VOID":
      return "Call resolved: void.";
    default:
      return "";
  }
}
