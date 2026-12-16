import {
  createOauthStateToken,
  verifyOauthStateToken,
  type GithubOauthState,
} from "@/lib/app-session";
import { getRedis, REDIS_KEYS } from "@/lib/redis";
import { safeReturnTo } from "@/lib/safe-return-to";

const OAUTH_TTL_SECONDS = 600;

/**
 * Prefer Redis for OAuth state (shared across instances, one-time GET+DEL).
 * Fall back to signed cookie JWT when Redis is not configured.
 */
export async function storeOauthState(state: GithubOauthState): Promise<{
  cookieValue: string;
}> {
  const redis = getRedis();
  if (redis) {
    await redis.set(
      REDIS_KEYS.oauth(state.state),
      {
        intent: state.intent,
        returnTo: state.returnTo,
      },
      { ex: OAUTH_TTL_SECONDS },
    );
    // Cookie holds only the opaque state id when Redis is used.
    return { cookieValue: state.state };
  }

  const cookieValue = await createOauthStateToken(state);
  return { cookieValue };
}

export async function consumeOauthState(
  cookieValue: string,
  expectedState: string,
): Promise<GithubOauthState | null> {
  const redis = getRedis();
  if (redis) {
    // Cookie should equal the random state when Redis path was used.
    if (cookieValue !== expectedState) {
      // Legacy: signed JWT cookie from before Redis — try verify then clear Redis miss.
      const legacy = await verifyOauthStateToken(cookieValue, expectedState);
      if (legacy) {
        await redis.del(REDIS_KEYS.oauth(expectedState)).catch(() => undefined);
        return legacy;
      }
      return null;
    }

    const key = REDIS_KEYS.oauth(expectedState);
    const payload = await redis.get<{
      intent?: string;
      returnTo?: string;
    }>(key);
    await redis.del(key);

    if (!payload) return null;
    return {
      state: expectedState,
      intent: payload.intent === "connect" ? "connect" : "login",
      returnTo: safeReturnTo(
        typeof payload.returnTo === "string" ? payload.returnTo : "/sync-user",
      ),
    };
  }

  return verifyOauthStateToken(cookieValue, expectedState);
}
