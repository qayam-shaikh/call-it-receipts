import { describe, expect, it } from "vitest";
import {
  SHARE_FALLBACK_LINE,
  barcodeBars,
  iqLine,
  lockScoreLabel,
  receiptNumber,
  safeShareCaption,
  settledLabel,
  shareText,
  siteHost,
  stampText,
  stampTone,
  streakLine,
  teamCode,
  whatsappUrl,
} from "../receipt";

describe("teamCode and lock label", () => {
  it("abbreviates one-word and multi-word team names", () => {
    expect(teamCode("India")).toBe("IND");
    expect(teamCode("Pakistan")).toBe("PAK");
    expect(teamCode("Sri Lanka")).toBe("SL");
    expect(teamCode("New Zealand")).toBe("NZ");
  });

  it("builds the LOCKED score label", () => {
    expect(lockScoreLabel("India", 128, 3)).toBe("IND 128/3");
  });

  it("labels the settled ball as over.ball", () => {
    expect(settledLabel({ over: 16, legalBallsInOverAfter: 6 })).toBe("16.6");
  });
});

describe("stampText (§12.1)", () => {
  const won = (earlyByBalls?: number) =>
    stampText({ status: "WON", earlyByBalls });

  it("uses singular and plural for balls early", () => {
    expect(won(1)).toBe("CALLED IT · 1 BALL EARLY");
    expect(won(2)).toBe("CALLED IT · 2 BALLS EARLY");
    expect(won(14)).toBe("CALLED IT · 14 BALLS EARLY");
  });

  it("adds no suffix when the call was not early", () => {
    expect(won(undefined)).toBe("CALLED IT");
    expect(won(0)).toBe("CALLED IT");
  });

  it("maps the other verdicts", () => {
    expect(stampText({ status: "LOST" })).toBe("NOT QUITE");
    expect(stampText({ status: "LOST", nearMissBy: 1 })).toBe("SO CLOSE");
    expect(stampText({ status: "VOID" })).toBe("VOID");
    expect(stampText({ status: "PENDING" })).toBe("PENDING");
  });

  it("colours a near miss like a loss and everything else grey", () => {
    expect(stampTone("WON")).toBe("won");
    expect(stampTone("LOST")).toBe("lost");
    expect(stampTone("VOID")).toBe("void");
    expect(stampTone("PENDING")).toBe("void");
  });
});

describe("IQ, streak and receipt number lines", () => {
  it("shows the IQ change and the new IQ", () => {
    expect(iqLine({ iqDelta: 20, iqAfter: 120 })).toBe("+20 → 120");
    expect(iqLine({ iqDelta: -12, iqAfter: 88 })).toBe("-12 → 88");
    expect(iqLine({ iqDelta: 0, iqAfter: 100 })).toBe("±0 → 100");
  });

  it("returns null for receipts printed before these fields existed", () => {
    expect(iqLine({})).toBeNull();
    expect(streakLine({})).toBeNull();
  });

  it("formats the streak, including a broken one", () => {
    expect(streakLine({ streakAfter: 3 })).toBe("x3");
    expect(streakLine({ streakAfter: 0 })).toBe("x0");
  });

  it("pads the receipt number and marks a missing one", () => {
    expect(receiptNumber(7)).toBe("#0007");
    expect(receiptNumber(12345)).toBe("#12345");
    expect(receiptNumber(undefined)).toBe("#----");
  });
});

describe("barcodeBars", () => {
  it("is deterministic for the same receipt id", () => {
    expect(barcodeBars("1733570000000-3")).toEqual(
      barcodeBars("1733570000000-3"),
    );
  });

  it("differs between receipt ids", () => {
    expect(barcodeBars("a-1")).not.toEqual(barcodeBars("a-2"));
  });

  it("returns the requested number of bars, each 1 to 3 px wide", () => {
    const bars = barcodeBars("abc", 30);
    expect(bars).toHaveLength(30);
    expect(bars.every((width) => width >= 1 && width <= 3)).toBe(true);
    expect(new Set(bars).size).toBeGreaterThan(1);
  });
});

describe("site URL and share text (§12.2)", () => {
  it("strips the scheme and trailing slash for display", () => {
    expect(siteHost("https://call-it-receipts.vercel.app/")).toBe(
      "call-it-receipts.vercel.app",
    );
    expect(siteHost("http://localhost:3000")).toBe("localhost:3000");
  });

  it("falls back to the default host when the URL is missing or blank", () => {
    expect(siteHost(undefined)).toBe("call-it-receipts.vercel.app");
    expect(siteHost("   ")).toBe("call-it-receipts.vercel.app");
  });

  it("puts the caption and the site URL in the share text", () => {
    expect(shareText("Called it.", "https://example.app/")).toBe(
      "Called it.\nhttps://example.app",
    );
  });

  it("builds an encoded wa.me link", () => {
    const url = whatsappUrl("Two overs, zero boundaries.", "https://example.app");
    expect(url.startsWith("https://wa.me/?text=")).toBe(true);
    expect(decodeURIComponent(url.slice("https://wa.me/?text=".length))).toBe(
      "Two overs, zero boundaries.\nhttps://example.app",
    );
  });

  it("never shares forbidden vocabulary, and keeps harmless words like better", () => {
    expect(safeShareCaption("Big money call")).toBe(SHARE_FALLBACK_LINE);
    expect(safeShareCaption("The odds were against you")).toBe(
      SHARE_FALLBACK_LINE,
    );
    expect(safeShareCaption("   ")).toBe(SHARE_FALLBACK_LINE);
    expect(safeShareCaption("Better than most")).toBe("Better than most");
    expect(shareText("Big money call")).toContain(SHARE_FALLBACK_LINE);
  });
});
