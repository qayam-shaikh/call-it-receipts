import { z } from "zod";
import { fallbackCaption } from "../../../ai/fallbackCaptions";
import type { Call } from "../../../engine/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({
  verdict: z.enum(["WON", "LOST", "VOID"]),
  callText: z.string().min(1).max(200),
  interpretation: z.string().min(1).max(140),
  chance: z.number().min(0).max(1),
  boldness: z.enum(["Safe", "Spicy", "Moonshot"]),
  earlyByBalls: z.number().int().nonnegative().optional(),
  nearMissBy: z.number().int().nonnegative().optional(),
  streak: z.number().int().nonnegative(),
  iqDelta: z.number().int(),
  tone: z.enum(["hype", "roast", "analyst"]),
  lang: z.enum(["en", "hinglish"]),
});

export async function POST(request: Request): Promise<Response> {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json(
      { caption: "Keep the receipt. The story is still good.", source: "fallback" },
      { status: 200 },
    );
  }
  const body = parsed.data;
  const call = {
    eval: {
      status: body.verdict,
      value: 0,
      windowClosed: true,
      earlyByBalls: body.earlyByBalls,
      nearMissBy: body.nearMissBy,
      progress: { legalBallsUsed: 0 },
    },
    boldness: body.boldness,
  } as Call;
  const caption = fallbackCaption(call, body.tone, body.lang);
  return Response.json({ caption, source: "fallback" }, { status: 200 });
}
