import { describe, expect, it } from "vitest";
import {
  AI_GLOBAL_LIMIT_PER_MINUTE,
  aiRateLimiter,
  checkAiBudget,
  clientIp,
  createRateLimiter,
} from "../rateLimit";

describe("rate limiter", () => {
  it("allows 10 requests per minute and blocks the 11th", () => {
    const limiter = createRateLimiter({ limit: 10, windowMs: 60_000 });
    const now = 1_000_000;

    for (let index = 0; index < 10; index += 1) {
      const decision = limiter.check("1.2.3.4", now);
      expect(decision.allowed).toBe(true);
      expect(decision.remaining).toBe(9 - index);
    }

    const blocked = limiter.check("1.2.3.4", now);
    expect(blocked).toMatchObject({
      allowed: false,
      remaining: 0,
      retryAfterSeconds: 60,
    });

    expect(limiter.check("1.2.3.4", now + 59_000).allowed).toBe(false);
    expect(limiter.check("1.2.3.4", now + 60_000).allowed).toBe(true);
  });

  it("keeps separate budgets per client", () => {
    const limiter = createRateLimiter({ limit: 2, windowMs: 60_000 });

    expect(limiter.check("a", 0).allowed).toBe(true);
    expect(limiter.check("a", 0).allowed).toBe(true);
    expect(limiter.check("a", 0).allowed).toBe(false);

    expect(limiter.check("b", 0).allowed).toBe(true);
  });

  it("reports a positive retry-after while the window is still open", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 60_000 });
    expect(limiter.check("a", 1_000).allowed).toBe(true);
    const blocked = limiter.check("a", 31_500);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBe(30);
  });

  it("resets all buckets on demand", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 60_000 });
    expect(limiter.check("a", 0).allowed).toBe(true);
    expect(limiter.check("a", 0).allowed).toBe(false);
    limiter.reset();
    expect(limiter.check("a", 0).allowed).toBe(true);
  });
});

describe("clientIp", () => {
  it("uses the first x-forwarded-for hop", () => {
    const request = new Request("http://localhost/api/parse-claim", {
      headers: { "x-forwarded-for": " 203.0.113.9 , 10.0.0.1" },
    });
    expect(clientIp(request)).toBe("203.0.113.9");
  });

  it("falls back to x-real-ip and then unknown", () => {
    const realIp = new Request("http://localhost/api/parse-claim", {
      headers: { "x-real-ip": "198.51.100.4" },
    });
    expect(clientIp(realIp)).toBe("198.51.100.4");

    const none = new Request("http://localhost/api/parse-claim");
    expect(clientIp(none)).toBe("unknown");
  });
});

describe("clientIp trust order", () => {
  it("prefers the platform x-real-ip over a client-supplied x-forwarded-for", () => {
    const request = new Request("http://localhost/api/parse-claim", {
      headers: { "x-forwarded-for": "1.2.3.4", "x-real-ip": "198.51.100.4" },
    });
    expect(clientIp(request)).toBe("198.51.100.4");
  });
});

describe("checkAiBudget", () => {
  it("caps AI calls across all clients even when every IP is new", () => {
    aiRateLimiter.reset();
    const now = 1_000_000;
    const results = Array.from({ length: AI_GLOBAL_LIMIT_PER_MINUTE + 1 }, (_, i) =>
      checkAiBudget(
        new Request("http://localhost/api/caption", {
          headers: { "x-real-ip": `10.0.0.${i}` },
        }),
        now,
      ),
    );
    expect(results.slice(0, -1).every((r) => r.allowed)).toBe(true);
    expect(results.at(-1)?.allowed).toBe(false);
    aiRateLimiter.reset();
  });
});
