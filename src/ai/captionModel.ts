import { Mistral } from "@mistralai/mistralai";
import {
  GEMINI_API_BASE,
  GeminiHttpError,
  geminiCaptionModel,
} from "./gemini";
import {
  buildCaptionPrompt,
  postProcessCaption,
  type CaptionRequest,
} from "./captionPrompt";
import { fallbackCaptionFor } from "./fallbackCaptions";

export const CAPTION_TIMEOUT_MS = 6_000;
export const CAPTION_TEMPERATURE = 0.7;
const CAPTION_MAX_OUTPUT_TOKENS = 200;

export interface CaptionCallInput {
  system: string;
  user: string;
  signal: AbortSignal;
}

/** Plain text generation: no tools, returns the raw model text. */
export type CaptionCaller = (input: CaptionCallInput) => Promise<string>;

export interface CaptionResult {
  caption: string;
  source: "ai" | "fallback";
}

class CaptionTimeoutError extends Error {
  constructor() {
    super("Caption model timed out");
    this.name = "CaptionTimeout";
  }
}

interface GeminiTextResponse {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string; thought?: boolean }> };
  }>;
  error?: { message?: string; status?: string };
}

export function createGeminiCaptionCaller(): CaptionCaller {
  return async ({ system, user, signal }) => {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) throw new Error("GEMINI_API_KEY is not configured");

    const response = await fetch(
      `${GEMINI_API_BASE}/models/${encodeURIComponent(geminiCaptionModel())}:generateContent`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: "user", parts: [{ text: user }] }],
          generationConfig: {
            temperature: CAPTION_TEMPERATURE,
            maxOutputTokens: CAPTION_MAX_OUTPUT_TOKENS,
            candidateCount: 1,
          },
        }),
        signal,
      },
    );

    const raw = await response.text();
    let body: GeminiTextResponse;
    try {
      body = JSON.parse(raw) as GeminiTextResponse;
    } catch {
      body = {};
    }

    if (!response.ok) {
      const detail =
        body.error?.status ??
        body.error?.message?.slice(0, 120) ??
        raw.slice(0, 120);
      throw new GeminiHttpError(response.status, detail);
    }

    const parts = body.candidates?.[0]?.content?.parts ?? [];
    return parts
      .filter((part) => !part.thought && typeof part.text === "string")
      .map((part) => part.text)
      .join("");
  };
}

export function createMistralCaptionCaller(): CaptionCaller {
  return async ({ system, user, signal }) => {
    const apiKey = process.env.MISTRAL_API_KEY?.trim();
    if (!apiKey) throw new Error("MISTRAL_API_KEY is not configured");

    const model =
      process.env.MISTRAL_MODEL_CAPTION?.trim() || "mistral-small-latest";
    const client = new Mistral({ apiKey });

    const response = await client.chat.complete(
      {
        model,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        temperature: CAPTION_TEMPERATURE,
        maxTokens: CAPTION_MAX_OUTPUT_TOKENS,
      },
      { signal, timeoutMs: CAPTION_TIMEOUT_MS },
    );

    const content: unknown = response.choices[0]?.message?.content;
    if (typeof content === "string") return content;
    if (Array.isArray(content)) {
      return content
        .map((chunk) =>
          typeof chunk === "object" &&
          chunk !== null &&
          (chunk as { type?: string }).type === "text"
            ? String((chunk as { text?: string }).text ?? "")
            : "",
        )
        .join("");
    }
    return "";
  };
}

export function fallbackResult(request: CaptionRequest): CaptionResult {
  return {
    caption: fallbackCaptionFor(
      {
        status: request.verdict,
        boldness: request.boldness,
        earlyByBalls: request.earlyByBalls,
        nearMissBy: request.nearMissBy,
      },
      request.lang,
    ),
    source: "fallback",
  };
}

function logFailure(error: unknown): void {
  // Log the failure kind and HTTP status only, never prompts or fan text.
  const name = error instanceof Error ? error.name : "Error";
  const status =
    typeof (error as { statusCode?: unknown })?.statusCode === "number"
      ? ` HTTP ${(error as { statusCode: number }).statusCode}`
      : "";
  console.error(`[caption] model call failed (${name}${status})`);
}

/**
 * The LLM only writes the line; any failure, timeout, empty or blocklisted
 * output falls back to the deterministic table (DESIGN §10.4).
 */
export async function generateCaption(options: {
  request: CaptionRequest;
  callModel: CaptionCaller;
  timeoutMs?: number;
}): Promise<CaptionResult> {
  const { request, callModel, timeoutMs = CAPTION_TIMEOUT_MS } = options;
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new CaptionTimeoutError());
    }, timeoutMs);
  });

  try {
    const prompt = buildCaptionPrompt(request);
    const raw = await Promise.race([
      callModel({ ...prompt, signal: controller.signal }),
      deadline,
    ]);
    const caption = postProcessCaption(raw);
    return caption ? { caption, source: "ai" } : fallbackResult(request);
  } catch (error) {
    logFailure(error);
    return fallbackResult(request);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
