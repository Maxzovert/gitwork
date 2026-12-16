import { randomUUID } from "crypto";

import { getRedis } from "./redis";

/**
 * Best-effort distributed lock via Upstash.
 * When Redis is unset, runs `fn` without locking (DB claims remain the safety net).
 */
export async function withRedisLock<T>(params: {
  key: string;
  ttlSeconds?: number;
  fn: () => Promise<T>;
}): Promise<T> {
  const redis = getRedis();
  const ttl = params.ttlSeconds ?? 30;
  const token = randomUUID();

  if (!redis) {
    return params.fn();
  }

  const acquired = await redis.set(params.key, token, {
    nx: true,
    ex: ttl,
  });

  if (acquired !== "OK") {
    throw new Error("Could not acquire lock. Try again.");
  }

  try {
    return await params.fn();
  } finally {
    try {
      const current = await redis.get<string>(params.key);
      if (current === token) {
        await redis.del(params.key);
      }
    } catch (error) {
      console.error("[redis-lock] release failed:", error);
    }
  }
}
