/**
 * Restrict post-auth redirects to same-origin relative paths.
 * Blocks protocol-relative URLs and backslash open-redirect tricks
 * (`/\evil.com` → `https://evil.com` under WHATWG URL parsing).
 */
export function safeReturnTo(
  redirectUrl: string | null | undefined,
  fallback = "/sync-user",
): string {
  if (!redirectUrl) return fallback;

  let value = redirectUrl.trim();
  try {
    value = decodeURIComponent(value);
  } catch {
    return fallback;
  }

  // Normalize backslashes that browsers/URL parsers treat as `/`.
  value = value.replace(/\\/g, "/");

  if (!value.startsWith("/") || value.startsWith("//")) {
    return fallback;
  }

  // Reject encoded / absolute-looking payloads after normalization.
  if (value.includes("://") || value.toLowerCase().startsWith("/\\")) {
    return fallback;
  }

  if (
    value.startsWith("/sign-in") ||
    value.startsWith("/sign-up") ||
    value.startsWith("/auth") ||
    value.startsWith("/api/auth")
  ) {
    return fallback;
  }

  return value;
}
