import { createGeminiParseCaller, geminiParseModel } from "./gemini";
import { createMistralParseCaller } from "./mistral";
import {
  createGeminiCaptionCaller,
  createMistralCaptionCaller,
  type CaptionCaller,
} from "./captionModel";
import type { ModelCaller } from "./parseClaim";

export type ParseProvider = "gemini" | "mistral" | "none";

/**
 * Gemini is preferred when its key is present (the user's active provider);
 * Mistral stays as the DESIGN.md fallback. Both adapters share the same
 * ModelCaller contract, so the core parse logic is provider-agnostic.
 */
export function parseProvider(): ParseProvider {
  if (process.env.GEMINI_API_KEY?.trim()) return "gemini";
  if (process.env.MISTRAL_API_KEY?.trim()) return "mistral";
  return "none";
}

export function parseModelName(): string {
  if (parseProvider() === "gemini") return geminiParseModel();
  return process.env.MISTRAL_MODEL_PARSE?.trim() || "mistral-small-latest";
}

export function createParseModelCaller(): ModelCaller {
  switch (parseProvider()) {
    case "gemini":
      return createGeminiParseCaller();
    case "mistral":
      return createMistralParseCaller();
    default:
      return async () => {
        throw new Error("No AI provider key is configured");
      };
  }
}

/** Captions use the same provider choice as parsing, but plain text and no tools. */
export function createCaptionModelCaller(): CaptionCaller {
  switch (parseProvider()) {
    case "gemini":
      return createGeminiCaptionCaller();
    case "mistral":
      return createMistralCaptionCaller();
    default:
      return async () => {
        throw new Error("No AI provider key is configured");
      };
  }
}
