const SECRET_KEY =
  /(token|secret|password|authorization|cookie|apikey|api_key|ciphertext|client_secret|access_token|refresh_token|webhook)/i;

const SECRET_VALUE =
  /\b(ghp_|gho_|ghu_|ghs_|ghr_|github_pat_[A-Za-z0-9_]+|sk_live_|sk_test_|whsec_|Bearer\s+[A-Za-z0-9._\-]+)\b/gi;

export function redactSecrets<T>(value: T, depth = 0): T {
  if (depth > 8 || value == null) return value;

  if (typeof value === "string") {
    return value.replace(SECRET_VALUE, "[REDACTED]") as T;
  }

  if (Array.isArray(value)) {
    return value.map((item) => redactSecrets(item, depth + 1)) as T;
  }

  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
      out[key] = SECRET_KEY.test(key)
        ? "[REDACTED]"
        : redactSecrets(nested, depth + 1);
    }
    return out as T;
  }

  return value;
}

export const sentryDataCollection = {
  userInfo: false as const,
  // Empty allowlist disables HTTP body capture in Sentry v10.
  httpBodies: [] as [],
  databaseQueryData: false as const,
  stackFrameVariables: false as const,
};

export function sentryBeforeSend<T extends { request?: unknown; extra?: unknown }>(
  event: T,
): T | null {
  return redactSecrets(event);
}
