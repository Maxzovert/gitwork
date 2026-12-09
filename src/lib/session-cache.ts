import { getRedis, REDIS_KEYS } from "@/lib/redis";

const SESSION_VERSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30d
const BAN_TTL_SECONDS = 60 * 60; // 1h cache; Postgres remains source of truth

export async function cacheSessionVersion(userId: string, version: number) {
  const redis = getRedis();
  if (!redis) return;
  try {
    await redis.set(REDIS_KEYS.sessionVersion(userId), version, {
      ex: SESSION_VERSION_TTL_SECONDS,
    });
  } catch (error) {
    console.error("[session-cache] set version failed:", error);
  }
}

export async function getCachedSessionVersion(
  userId: string,
): Promise<number | null> {
  const redis = getRedis();
  if (!redis) return null;
  try {
    const value = await redis.get<number | string>(
      REDIS_KEYS.sessionVersion(userId),
    );
    if (value == null) return null;
    const n = typeof value === "number" ? value : Number(value);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

export async function cacheBanFlag(userId: string, banned: boolean) {
  const redis = getRedis();
  if (!redis) return;
  try {
    const key = REDIS_KEYS.ban(userId);
    if (banned) {
      await redis.set(key, "1", { ex: BAN_TTL_SECONDS });
    } else {
      await redis.del(key);
    }
  } catch (error) {
    console.error("[session-cache] ban flag failed:", error);
  }
}

export async function getCachedBanFlag(userId: string): Promise<boolean | null> {
  const redis = getRedis();
  if (!redis) return null;
  try {
    const value = await redis.get(REDIS_KEYS.ban(userId));
    if (value == null) return null;
    return value === "1" || value === 1;
  } catch {
    return null;
  }
}
