export interface RateLimitDecision {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
}

interface Bucket {
  count: number;
  resetAt: number;
}

export interface RateLimiter {
  check(key: string, now?: number): RateLimitDecision;
  reset(): void;
}

/**
 * In-memory fixed-window limiter. Per serverless instance only, as noted in
 * DESIGN.md §10.5. The default instance is shared by every AI route so the
 * 10/minute budget is not multiplied per endpoint, and it stays at or below
 * the free-tier requests-per-minute cap of the active provider.
 */
export function createRateLimiter(options: {
  limit: number;
  windowMs: number;
}): RateLimiter {
  const { limit, windowMs } = options;
  const buckets = new Map<string, Bucket>();
  let checks = 0;

  function prune(now: number): void {
    for (const [key, bucket] of buckets) {
      if (now >= bucket.resetAt) buckets.delete(key);
    }
  }

  return {
    check(key, now = Date.now()) {
      checks += 1;
      if (checks % 256 === 0 || buckets.size > 2_000) prune(now);

      const bucket = buckets.get(key);
      if (!bucket || now >= bucket.resetAt) {
        buckets.set(key, { count: 1, resetAt: now + windowMs });
        return {
          allowed: true,
          limit,
          remaining: limit - 1,
          retryAfterSeconds: 0,
        };
      }

      if (bucket.count >= limit) {
        return {
          allowed: false,
          limit,
          remaining: 0,
          retryAfterSeconds: Math.max(
            1,
            Math.ceil((bucket.resetAt - now) / 1_000),
          ),
        };
      }

      bucket.count += 1;
      return {
        allowed: true,
        limit,
        remaining: limit - bucket.count,
        retryAfterSeconds: 0,
      };
    },

    reset() {
      buckets.clear();
      checks = 0;
    },
  };
}

const perClientAiLimiter = createRateLimiter({ limit: 10, windowMs: 60_000 });

/**
 * Cap on AI calls per instance across ALL clients, so rotating IPs (or a
 * spoofed header off Vercel) cannot burn the small free-tier provider quota.
 */
export const AI_GLOBAL_LIMIT_PER_MINUTE = 15;
const globalAiLimiter = createRateLimiter({
  limit: AI_GLOBAL_LIMIT_PER_MINUTE,
  windowMs: 60_000,
});

/** Per-client AI limiter; reset() also clears the global cap (tests). */
export const aiRateLimiter: RateLimiter = {
  check: (key, now) => perClientAiLimiter.check(key, now),
  reset() {
    perClientAiLimiter.reset();
    globalAiLimiter.reset();
  },
};

/** Shared AI budget for every AI route: per-client 10/min, then a global cap. */
export function checkAiBudget(request: Request, now = Date.now()): RateLimitDecision {
  const perClient = aiRateLimiter.check(clientIp(request), now);
  if (!perClient.allowed) return perClient;
  const global = globalAiLimiter.check("all", now);
  return global.allowed ? perClient : global;
}

/**
 * Best-effort client IP. Vercel sets x-real-ip itself (clients cannot spoof it
 * there), so it wins over the client-supplied left-most x-forwarded-for hop.
 */
export function clientIp(request: Request): string {
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, 64);
  const forwarded = request.headers.get("x-forwarded-for");
  const first = forwarded?.split(",")[0]?.trim();
  if (first) return first.slice(0, 64);
  return "unknown";
}
