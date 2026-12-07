import { Mistral } from "@mistralai/mistralai";
import { PARSE_TOOLS } from "./parsePrompt";
import type { ModelCaller, ModelToolCall } from "./parseClaim";

export const PARSE_TIMEOUT_MS = 20_000;

/**
 * Real Mistral caller for the parse route. The SDK returns tool arguments as a
 * JSON string; malformed JSON becomes an empty call so the core can retry once
 * with a validation message instead of throwing away the whole request.
 */
export function createMistralParseCaller(): ModelCaller {
  return async ({ system, messages, signal }): Promise<ModelToolCall> => {
    const apiKey = process.env.MISTRAL_API_KEY?.trim();
    if (!apiKey) throw new Error("MISTRAL_API_KEY is not configured");

    const model =
      process.env.MISTRAL_MODEL_PARSE?.trim() || "mistral-small-latest";
    const client = new Mistral({ apiKey });

    const response = await client.chat.complete(
      {
        model,
        messages: [
          { role: "system", content: system },
          ...messages.map((message) => ({
            role: message.role,
            content: message.content,
          })),
        ],
        tools: PARSE_TOOLS,
        toolChoice: "any",
        parallelToolCalls: false,
        temperature: 0,
        randomSeed: 42,
        maxTokens: 800,
      },
      { signal, timeoutMs: PARSE_TIMEOUT_MS },
    );

    const toolCall = response.choices[0]?.message?.toolCalls?.[0];
    if (!toolCall) return { name: "", arguments: null };

    let args: unknown = toolCall.function.arguments;
    if (typeof args === "string") {
      try {
        args = JSON.parse(args);
      } catch {
        args = null;
      }
    }

    return { name: toolCall.function.name, arguments: args };
  };
}
