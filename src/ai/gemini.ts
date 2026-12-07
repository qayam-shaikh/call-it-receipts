import type { ModelCaller, ModelToolCall } from "./parseClaim";
import { GEMINI_PARSE_TOOLS } from "./geminiSchema";

export const DEFAULT_GEMINI_PARSE_MODEL = "gemini-3.5-flash-lite";

export const GEMINI_API_BASE =
  "https://generativelanguage.googleapis.com/v1beta";

interface GeminiFunctionCall {
  name?: string;
  args?: unknown;
}

interface GeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
        functionCall?: GeminiFunctionCall;
      }>;
    };
    finishReason?: string;
  }>;
  promptFeedback?: { blockReason?: string };
  error?: { message?: string; status?: string };
}

export class GeminiHttpError extends Error {
  readonly statusCode: number;

  constructor(status: number, detail: string) {
    super(
      `Gemini request failed with HTTP ${status}${detail ? `: ${detail}` : ""}`,
    );
    this.name = "GeminiError";
    this.statusCode = status;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Gemini's function schema can only declare `target` as a string (a claim's
 * target is either a count or a team name). Turn digit strings back into
 * numbers before zod sees them.
 */
function normalizeArguments(args: unknown): unknown {
  if (!isRecord(args)) return args;

  const copy = JSON.parse(JSON.stringify(args)) as Record<string, unknown>;
  const claim = copy.claim;
  if (isRecord(claim) && typeof claim.target === "string") {
    const target = claim.target.trim();
    if (/^\d+$/.test(target)) claim.target = Number(target);
  }
  return copy;
}

export function geminiParseModel(): string {
  return (
    process.env.GEMINI_MODEL_PARSE?.trim() || DEFAULT_GEMINI_PARSE_MODEL
  );
}

export function geminiCaptionModel(): string {
  return (
    process.env.GEMINI_MODEL_CAPTION?.trim() || DEFAULT_GEMINI_PARSE_MODEL
  );
}

/**
 * Minimal Gemini REST caller. Uses the same system prompt and tool contracts
 * as the Mistral adapter; response tool arguments already arrive as objects.
 */
export function createGeminiParseCaller(): ModelCaller {
  return async ({ system, messages, signal }): Promise<ModelToolCall> => {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) throw new Error("GEMINI_API_KEY is not configured");

    const model = geminiParseModel();
    const response = await fetch(
      `${GEMINI_API_BASE}/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [
            {
              role: "user",
              parts: [
                { text: messages.map((message) => message.content).join("\n\n") },
              ],
            },
          ],
          tools: GEMINI_PARSE_TOOLS,
          toolConfig: { functionCallingConfig: { mode: "ANY" } },
          generationConfig: {
            temperature: 0,
            maxOutputTokens: 800,
            candidateCount: 1,
          },
        }),
        signal,
      },
    );

    const raw = await response.text();
    let body: GeminiResponse;
    try {
      body = JSON.parse(raw) as GeminiResponse;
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
    const call = parts.find((part) => part.functionCall)?.functionCall;
    if (!call?.name) return { name: "", arguments: null };

    return {
      name: call.name,
      arguments: normalizeArguments(call.args),
    };
  };
}
