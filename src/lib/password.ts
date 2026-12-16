import { createHmac } from "crypto";
import { compare, hash } from "bcryptjs";

const ROUNDS = 12;

function pepper() {
  const raw = process.env.PASSWORD_PEPPER?.trim() ?? "";
  if (raw.length < 32) {
    throw new Error(
      "PASSWORD_PEPPER must be at least 32 characters. Generate one with: openssl rand -hex 32",
    );
  }
  return raw;
}

/**
 * Server-side pepper. The bcrypt hash then adds a unique salt, so the
 * database never stores the password, the salt, or the pepper.
 */
function peppered(password: string) {
  return createHmac("sha256", pepper()).update(password).digest("base64url");
}

export async function hashPassword(password: string) {
  return hash(peppered(password), ROUNDS);
}

/**
 * Accepts peppered hashes (email/password accounts) and legacy bcrypt hashes
 * created before the pepper (admin-issued demo accounts).
 */
export async function verifyPassword(password: string, passwordHash: string) {
  try {
    if (await compare(peppered(password), passwordHash)) return true;
  } catch {
    // Pepper missing or hash is a legacy bcrypt string. Fall through.
  }
  return compare(password, passwordHash);
}

export function isPasswordOnlyAccount(user: {
  passwordHash: string | null;
  auth0Sub?: string | null;
  githubUserId?: string | null;
}) {
  return Boolean(user.passwordHash) && !user.auth0Sub && !user.githubUserId;
}
