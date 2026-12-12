import { Ratelimit } from "@upstash/ratelimit";

import { getRedis } from "./redis";

type Bucket = {
  count: number;
  resetAt: number;
};

const memoryBuckets = new Map<string, Bucket>();
const upstashLimiters = new Map<string, Ratelimit>();

function memoryRateLimit(params: {
  key: string;
  limit: number;
  windowMs: number;
}): { ok: true; remaining: number } | { ok: false; retryAfterMs: number } {
  const now = Date.now();
  const existing = memoryBuckets.get(params.key);

  if (!existing || existing.resetAt <= now) {
    memoryBuckets.set(params.key, {
      count: 1,
      resetAt: now + params.windowMs,
    });
    return { ok: true, remaining: params.limit - 1 };
  }

  if (existing.count >= params.limit) {
    return { ok: false, retryAfterMs: Math.max(0, existing.resetAt - now) };
  }

  existing.count += 1;
  return { ok: true, remaining: params.limit - existing.count };
}

function limiterFor(windowMs: number, limit: number) {
  const redis = getRedis();
  if (!redis) return null;

  const cacheKey = `${limit}:${windowMs}`;
  let limiter = upstashLimiters.get(cacheKey);
  if (!limiter) {
    const seconds = Math.max(1, Math.ceil(windowMs / 1000));
    limiter = new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(limit, `${seconds} s`),
      prefix: "rl",
      analytics: false,
    });
    upstashLimiters.set(cacheKey, limiter);
  }
  return limiter;
}

/**
 * Distributed rate limit via Upstash when configured; otherwise in-memory
 * (single-instance / local / tests).
 */
export async function rateLimit(params: {
  key: string;
  limit: number;
  windowMs: number;
}): Promise<
  { ok: true; remaining: number } | { ok: false; retryAfterMs: number }
> {
  const limiter = limiterFor(params.windowMs, params.limit);
  if (!limiter) {
    return memoryRateLimit(params);
  }

  try {
    const result = await limiter.limit(params.key);
    if (result.success) {
      return { ok: true, remaining: result.remaining };
    }
    return {
      ok: false,
      retryAfterMs: Math.max(0, result.reset - Date.now()),
    };
  } catch (error) {
    console.error("[rate-limit] Upstash failed, falling back to memory:", error);
    return memoryRateLimit(params);
  }
}

export function clientIpFromHeaders(headers: Headers) {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || "unknown";
  return headers.get("x-real-ip")?.trim() || "unknown";
}

/** Test helper */
export function __resetRateLimitBuckets() {
  memoryBuckets.clear();
  upstashLimiters.clear();
}
