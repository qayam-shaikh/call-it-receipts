import {
  captionRequestSchema,
  type CaptionRequest,
} from "@/ai/captionPrompt";
import {
  fallbackResult,
  generateCaption,
  type CaptionResult,
} from "@/ai/captionModel";
import { createCaptionModelCaller } from "@/ai/provider";
import { aiRateLimiter, clientIp } from "@/lib/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_CAPTION_BODY_CHARS = 2_000;
const GENERIC_FALLBACK: CaptionResult = {
  caption: "Keep the receipt. The story is still good.",
  source: "fallback",
};

/** Always HTTP 200: a missing caption must never break the receipt. */
function json(
  body: CaptionResult,
  headers?: Record<string, string>,
): Response {
  return Response.json(body, {
    status: 200,
    headers: { "cache-control": "no-store", ...headers },
  });
}

async function readRequest(request: Request): Promise<CaptionRequest | null> {
  let raw: string;
  try {
    raw = await request.text();
  } catch {
    return null;
  }
  if (raw.length === 0 || raw.length > MAX_CAPTION_BODY_CHARS) return null;

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return null;
  }

  const parsed = captionRequestSchema.safeParse(body);
  return parsed.success ? parsed.data : null;
}

export async function POST(request: Request): Promise<Response> {
  const body = await readRequest(request);
  if (!body) return json(GENERIC_FALLBACK);

  // Same limiter instance as /api/parse-claim: one shared per-IP AI budget.
  const decision = aiRateLimiter.check(clientIp(request));
  if (!decision.allowed) {
    return json(fallbackResult(body), {
      "retry-after": String(decision.retryAfterSeconds),
    });
  }

  const result = await generateCaption({
    request: body,
    callModel: createCaptionModelCaller(),
  });
  return json(result);
}
