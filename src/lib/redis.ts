import { Redis } from "@upstash/redis";

let cached: Redis | null | undefined;

/**
 * Shared Upstash Redis client. Returns null when env is unset so local/dev
 * can fall back to in-memory rate limits and cookie OAuth state.
 */
export function getRedis(): Redis | null {
  if (cached !== undefined) return cached;

  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) {
    cached = null;
    return null;
  }

  cached = new Redis({ url, token });
  return cached;
}

export function isRedisConfigured() {
  return Boolean(getRedis());
}

/** Test helper to clear the singleton. */
export function __resetRedisClient() {
  cached = undefined;
}

export const REDIS_KEYS = {
  sessionVersion: (userId: string) => `sessionVersion:${userId}`,
  ban: (userId: string) => `ban:${userId}`,
  oauth: (state: string) => `oauth:${state}`,
  fulfillLock: (externalId: string) => `lock:fulfill:${externalId}`,
  passwordReset: (token: string) => `pwdreset:${token}`,
  passwordResetUser: (userId: string) => `pwdreset:user:${userId}`,
} as const;
