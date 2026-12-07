import { MATCH_META } from "@/ai/matchMeta";
import { parseClaim } from "@/ai/parseClaim";
import { createParseModelCaller } from "@/ai/provider";
import {
  MAX_PARSE_BODY_CHARS,
  parseRequestSchema,
} from "@/ai/schemas";
import type { ParseResponse } from "@/ai/types";
import { aiRateLimiter, clientIp } from "@/lib/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const INVALID_INPUT: ParseResponse = {
  ok: false,
  reason: "INVALID",
  message:
    'Write a short call (3-200 characters), like "No boundary till the 17th".',
  suggestions: ["No boundary till the 17th", "Wicket in the next 3 balls"],
};

function json(
  body: ParseResponse,
  headers?: Record<string, string>,
): Response {
  return Response.json(body, {
    status: 200,
    headers: {
      "cache-control": "no-store",
      ...headers,
    },
  });
}

function rateLimited(retryAfterSeconds: number): ParseResponse {
  return {
    ok: false,
    reason: "RATE_LIMITED",
    message:
      "Easy there, skipper - that's 10 calls a minute. Give it a few seconds and try again.",
    suggestions: [],
  };
}

export async function POST(request: Request): Promise<Response> {
  const decision = aiRateLimiter.check(clientIp(request));
  if (!decision.allowed) {
    return json(rateLimited(decision.retryAfterSeconds), {
      "retry-after": String(decision.retryAfterSeconds),
    });
  }

  let raw: string;
  try {
    raw = await request.text();
  } catch {
    return json(INVALID_INPUT);
  }

  if (raw.length === 0 || raw.length > MAX_PARSE_BODY_CHARS) {
    return json(INVALID_INPUT);
  }

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json(INVALID_INPUT);
  }

  const parsed = parseRequestSchema.safeParse(body);
  if (!parsed.success) return json(INVALID_INPUT);

  const response = await parseClaim({
    text: parsed.data.text,
    state: parsed.data.state,
    meta: MATCH_META,
    callModel: createParseModelCaller(),
  });

  return json(response);
}
