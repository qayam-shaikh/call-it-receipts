import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CaptionCaller } from "@/ai/captionModel";
import { aiRateLimiter } from "@/lib/rateLimit";

const mock = vi.hoisted(() => ({
  caller: null as null | CaptionCaller,
  calls: 0,
}));

vi.mock("@/ai/provider", () => ({
  createCaptionModelCaller: (): CaptionCaller => async (input) => {
    mock.calls += 1;
    if (!mock.caller) throw new Error("No AI provider key is configured");
    return mock.caller(input);
  },
}));

const { POST } = await import("../route");

const BODY = {
  verdict: "LOST",
  callText: "no boundary till the 17th",
  interpretation: "No boundary from now until the 17th over starts.",
  chance: 0.4,
  boldness: "Spicy",
  nearMissBy: 1,
  streak: 0,
  iqDelta: -8,
  tone: "roast",
  lang: "en",
};

function request(body: unknown, raw?: string): Request {
  return new Request("http://localhost/api/caption", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": "9.9.9.9" },
    body: raw ?? JSON.stringify(body),
  });
}

beforeEach(() => {
  aiRateLimiter.reset();
  mock.caller = null;
  mock.calls = 0;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("POST /api/caption", () => {
  it("returns an AI caption with HTTP 200", async () => {
    mock.caller = async () => '"One boundary ruined it. Classic."';
    const response = await POST(request(BODY));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      caption: "One boundary ruined it. Classic.",
      source: "ai",
    });
  });

  it("passes the requested tone and language to the model", async () => {
    let seen = "";
    mock.caller = async (input) => {
      seen = input.user;
      return "Itna kareeb, yaar.";
    };
    await POST(request({ ...BODY, tone: "analyst", lang: "hinglish" }));
    expect(seen).toContain("tone: analyst");
    expect(seen).toContain("language: hinglish");
  });

  it("falls back with HTTP 200 when no provider key is configured", async () => {
    const response = await POST(request(BODY));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      caption: "So close the third umpire wants a look.",
      source: "fallback",
    });
  });

  it("falls back when the model output is blocklisted", async () => {
    mock.caller = async () => "Lost the bet by one boundary";
    const body = await (await POST(request(BODY))).json();
    expect(body.source).toBe("fallback");
  });

  it("returns a generic fallback for an invalid or oversized body", async () => {
    for (const bad of [
      request({ verdict: "WON" }),
      request(null, "not json"),
      request(null, ""),
      request(null, "x".repeat(5_000)),
    ]) {
      const response = await POST(bad);
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body.source).toBe("fallback");
      expect(typeof body.caption).toBe("string");
    }
    expect(mock.calls).toBe(0);
  });

  it("rate limits at 10 per minute and skips the model when blocked", async () => {
    mock.caller = async () => "Fresh line every time.";
    for (let index = 0; index < 10; index += 1) {
      const body = await (await POST(request(BODY))).json();
      expect(body.source).toBe("ai");
    }

    const blocked = await POST(request(BODY));
    expect(blocked.status).toBe(200);
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(await blocked.json()).toEqual({
      caption: "So close the third umpire wants a look.",
      source: "fallback",
    });
    expect(mock.calls).toBe(10);
  });

  it("shares its budget with the parse route", async () => {
    mock.caller = async () => "Another line.";
    for (let index = 0; index < 10; index += 1) {
      aiRateLimiter.check("9.9.9.9");
    }
    const body = await (await POST(request(BODY))).json();
    expect(body.source).toBe("fallback");
    expect(mock.calls).toBe(0);
  });
});
