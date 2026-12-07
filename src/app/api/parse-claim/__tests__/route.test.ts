import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GOLDEN_STATE } from "@/ai/__golden__/state";
import type { ModelCallInput } from "@/ai/parseClaim";
import { aiRateLimiter } from "@/lib/rateLimit";

const mock = vi.hoisted(() => ({
  caller: null as null | ((input: ModelCallInput) => Promise<unknown>),
}));

vi.mock("@/ai/provider", () => ({
  createParseModelCaller: () => async (input: ModelCallInput) => {
    if (!mock.caller) throw new Error("No mock caller configured.");
    return mock.caller(input);
  },
}));

const { POST } = await import("../route");

function request(body: unknown): Request {
  return new Request("http://localhost/api/parse-claim", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  aiRateLimiter.reset();
  mock.caller = null;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("POST /api/parse-claim", () => {
  it("returns a validated claim with HTTP 200", async () => {
    mock.caller = async () => ({
      name: "submit_claim",
      arguments: {
        claim: {
          measure: "SIX",
          filters: {},
          comparator: ">=",
          target: 1,
          window: { end: { type: "BALLS", n: 1 } },
          countFrom: "LOCK",
        },
        interpretation: "A six off the next legal ball.",
        confidence: 0.9,
        assumptions: [],
      },
    });

    const response = await POST(
      request({ text: "next ball is a six", state: GOLDEN_STATE }),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      ok: true,
      interpretation: "A six off the next legal ball.",
      confidence: 0.9,
    });
  });

  it("returns AI_DOWN with HTTP 200 when the model call fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mock.caller = async () => {
      throw new Error("HTTP 401");
    };

    const response = await POST(
      request({ text: "next ball is a six", state: GOLDEN_STATE }),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ ok: false, reason: "AI_DOWN" });
  });

  it("returns INVALID with HTTP 200 for malformed input", async () => {
    const short = await POST(
      request({ text: "ab", state: GOLDEN_STATE }),
    );
    expect(short.status).toBe(200);
    expect(await short.json()).toMatchObject({
      ok: false,
      reason: "INVALID",
    });

    const missingState = await POST(request({ text: "next ball is a six" }));
    expect(missingState.status).toBe(200);
    expect(await missingState.json()).toMatchObject({
      ok: false,
      reason: "INVALID",
    });
  });

  it("returns RATE_LIMITED with HTTP 200 and Retry-After once the budget is gone", async () => {
    const now = Date.now();
    for (let index = 0; index < 10; index += 1) {
      aiRateLimiter.check("unknown", now);
    }

    const response = await POST(
      request({ text: "next ball is a six", state: GOLDEN_STATE }),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get("retry-after")).toBeTruthy();
    expect(body).toMatchObject({ ok: false, reason: "RATE_LIMITED" });
  });

  it("sets no-store on every JSON response", async () => {
    const response = await POST(request({ text: "ab", state: GOLDEN_STATE }));
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});
