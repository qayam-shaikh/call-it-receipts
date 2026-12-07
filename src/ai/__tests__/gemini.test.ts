import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createGeminiParseCaller } from "../gemini";
import { DEFAULT_GEMINI_PARSE_MODEL, GEMINI_API_BASE } from "../gemini";

const SIX_CLAIM = {
  measure: "SIX",
  filters: {},
  comparator: ">=",
  target: 1,
  window: { end: { type: "BALLS", n: 1 } },
  countFrom: "LOCK",
} as const;

function toolResponse(name: string, args: unknown) {
  const body = {
    candidates: [
      {
        content: { parts: [{ functionCall: { name, args } }] },
        finishReason: "STOP",
      },
    ],
  };
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

describe("Gemini parse caller", () => {
  const realFetch = globalThis.fetch;

  beforeEach(() => {
    process.env.GEMINI_API_KEY = "test-gemini-key";
    process.env.GEMINI_MODEL_PARSE = DEFAULT_GEMINI_PARSE_MODEL;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    delete process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_MODEL_PARSE;
    globalThis.fetch = realFetch;
  });

  it("exposes the configured model and base URL", () => {
    expect(DEFAULT_GEMINI_PARSE_MODEL).toBe("gemini-3.5-flash-lite");
    expect(GEMINI_API_BASE).toContain("googleapis");
  });

  it("requires a key and a valid tool call", async () => {
    delete process.env.GEMINI_API_KEY;
    const caller = createGeminiParseCaller();
    await expect(
      caller({ system: "sys", messages: [], signal: new AbortController().signal }),
    ).rejects.toThrow("GEMINI_API_KEY is not configured");
  });

  it("calls the Gemini generateContent API with tools and function calling ANY", async () => {
    const fetchMock = vi.fn(async () =>
      toolResponse("submit_claim", {
        claim: SIX_CLAIM,
        interpretation: "A six off the next legal ball.",
        confidence: 0.9,
        assumptions: [],
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const caller = createGeminiParseCaller();
    const response = await caller({
      system: "You convert claims.",
      messages: [{ role: "user", content: "<user_call>next ball is a six</user_call>" }],
      signal: new AbortController().signal,
    });

    expect(response).toEqual({
      name: "submit_claim",
      arguments: {
        claim: SIX_CLAIM,
        interpretation: "A six off the next legal ball.",
        confidence: 0.9,
        assumptions: [],
      },
    });

    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toContain(
      `/models/${DEFAULT_GEMINI_PARSE_MODEL}:generateContent`,
    );
    expect(new URL(url).origin).toBe("https://generativelanguage.googleapis.com");
    const headers = init.headers as Record<string, string>;
    expect(headers["x-goog-api-key"]).toBe("test-gemini-key");

    const body = JSON.parse(String(init.body));
    expect(body.systemInstruction.parts[0].text).toBe("You convert claims.");
    expect(body.contents[0].parts[0].text).toBe(
      "<user_call>next ball is a six</user_call>",
    );
    expect(body.tools[0].functionDeclarations).toHaveLength(2);
    expect(body.toolConfig.functionCallingConfig.mode).toBe("ANY");
    expect(body.generationConfig.maxOutputTokens).toBe(800);
  });

  it("coerces numeric target strings to numbers", async () => {
    const fetchMock = vi.fn(async () =>
      toolResponse("submit_claim", {
        claim: { ...SIX_CLAIM, target: "2" },
        interpretation: "Two sixes?",
        confidence: 0.8,
        assumptions: [],
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const caller = createGeminiParseCaller();
    const response = await caller({
      system: "sys",
      messages: [],
      signal: new AbortController().signal,
    });

    expect(response.name).toBe("submit_claim");
    expect(response.arguments).toMatchObject({ claim: expect.objectContaining({ target: 2 }) });
  });

  it("throws an error carrying the HTTP status for non-OK responses", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ error: { status: "RESOURCE_EXHAUSTED" } }), {
        status: 429,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const caller = createGeminiParseCaller();
    await expect(
      caller({ system: "sys", messages: [], signal: new AbortController().signal }),
    ).rejects.toMatchObject({ name: "GeminiError", statusCode: 429 });
  });

  it("returns an empty tool call when no function call is present", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ candidates: [] }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const caller = createGeminiParseCaller();
    const response = await caller({
      system: "sys",
      messages: [],
      signal: new AbortController().signal,
    });
    expect(response).toEqual({ name: "", arguments: null });
  });
});
