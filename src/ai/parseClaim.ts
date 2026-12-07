import type { MatchMeta, MatchState } from "../engine/types";
import { validateClaim } from "../engine/schema";
import {
  formatZodError,
  rejectClaimArgsSchema,
  stateMatchesMeta,
  submitClaimArgsSchema,
} from "./schemas";
import {
  buildParsePrompt,
  buildRetryMessage,
  type ChatMessage,
} from "./parsePrompt";
import type { ParseResponse } from "./types";

export interface ModelCallInput {
  system: string;
  messages: ChatMessage[];
  signal: AbortSignal;
}

export interface ModelToolCall {
  name: string;
  arguments: unknown;
}

export type ModelCaller = (input: ModelCallInput) => Promise<ModelToolCall>;

const DEFAULT_TIMEOUT_MS = 20_000;
const MAX_ATTEMPTS = 2;

const INVALID_RESPONSE: ParseResponse = {
  ok: false,
  reason: "INVALID",
  message:
    "I couldn't pin that down - try a simpler call or tap a suggestion.",
  suggestions: [],
};

const AI_DOWN_RESPONSE: ParseResponse = {
  ok: false,
  reason: "AI_DOWN",
  message:
    "The call-reader is off the field right now. Tap a quick call below - those work without AI.",
  suggestions: [],
};

const STALE_STATE_RESPONSE: ParseResponse = {
  ok: false,
  reason: "INVALID",
  message: "That match state looks stale. Reload the page and try again.",
  suggestions: [],
};

class ModelTimeoutError extends Error {
  constructor() {
    super("The model call timed out.");
    this.name = "ModelTimeoutError";
  }
}

type ToolOutcome =
  | { kind: "success"; response: ParseResponse }
  | { kind: "reject"; response: ParseResponse }
  | { kind: "invalid"; error: string };

function interpretToolCall(
  toolCall: ModelToolCall,
  state: MatchState,
  meta: MatchMeta,
): ToolOutcome {
  if (toolCall.name === "reject_claim") {
    const parsed = rejectClaimArgsSchema.safeParse(toolCall.arguments);
    if (!parsed.success) {
      return { kind: "invalid", error: formatZodError(parsed.error) };
    }
    return {
      kind: "reject",
      response: {
        ok: false,
        reason: parsed.data.reason,
        message: parsed.data.message,
        suggestions: parsed.data.suggestions,
      },
    };
  }

  if (toolCall.name !== "submit_claim") {
    return {
      kind: "invalid",
      error: `Unknown tool "${toolCall.name}". Call exactly one of submit_claim or reject_claim.`,
    };
  }

  const parsed = submitClaimArgsSchema.safeParse(toolCall.arguments);
  if (!parsed.success) {
    return { kind: "invalid", error: formatZodError(parsed.error) };
  }

  const claimCheck = validateClaim(parsed.data.claim, state, meta);
  if (!claimCheck.ok) {
    return { kind: "invalid", error: claimCheck.error };
  }

  return {
    kind: "success",
    response: {
      ok: true,
      claim: claimCheck.claim,
      interpretation: parsed.data.interpretation,
      confidence: parsed.data.confidence,
      assumptions: parsed.data.assumptions,
    },
  };
}

function remainingMs(deadline: number): number {
  return deadline - Date.now();
}

async function callWithDeadline(
  callModel: ModelCaller,
  input: ModelCallInput,
  controller: AbortController,
  deadline: number,
): Promise<ModelToolCall> {
  const remaining = remainingMs(deadline);
  if (remaining <= 0) throw new ModelTimeoutError();

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new ModelTimeoutError());
    }, remaining);
  });

  try {
    return await Promise.race([callModel(input), timeout]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

function logModelFailure(error: unknown): void {
  const name = error instanceof Error ? error.name : "UnknownError";
  const status =
    error instanceof Error && "statusCode" in error
      ? (error as { statusCode?: unknown }).statusCode
      : undefined;
  const statusText = typeof status === "number" ? ` HTTP ${status}` : "";
  // Log the failure type and HTTP status only - never the prompt or fan text.
  console.error(`[parse-claim] model call failed (${name}${statusText})`);
}

export async function parseClaim(options: {
  text: string;
  state: MatchState;
  meta: MatchMeta;
  callModel: ModelCaller;
  timeoutMs?: number;
}): Promise<ParseResponse> {
  const { text, state, meta, callModel } = options;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  if (!stateMatchesMeta(state, meta)) return STALE_STATE_RESPONSE;

  const prompt = buildParsePrompt(text, state);
  const controller = new AbortController();
  const deadline = Date.now() + timeoutMs;
  let lastError = "The model did not return a valid tool call.";

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    const messages =
      attempt === 1
        ? prompt.messages
        : [...prompt.messages, buildRetryMessage(lastError)];

    let toolCall: ModelToolCall;
    try {
      toolCall = await callWithDeadline(
        callModel,
        { system: prompt.system, messages, signal: controller.signal },
        controller,
        deadline,
      );
    } catch (error) {
      logModelFailure(error);
      return AI_DOWN_RESPONSE;
    }

    const outcome = interpretToolCall(toolCall, state, meta);
    if (outcome.kind === "success" || outcome.kind === "reject") {
      return outcome.response;
    }
    lastError = outcome.error;
  }

  return INVALID_RESPONSE;
}
