import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";

const ALGO = "aes-256-gcm";
const IV_LENGTH = 12;
export const CURRENT_TOKEN_KEY_VERSION = 1;

function getEncryptionKey() {
  const raw = process.env.TOKEN_ENCRYPTION_KEY?.trim();
  if (!raw) {
    throw new Error(
      "TOKEN_ENCRYPTION_KEY is not set. Generate one with: openssl rand -hex 32",
    );
  }

  // Accept 64-char hex or 32-byte utf8 / base64-ish strings padded via sha if needed
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, "hex");
  }

  const asBuf = Buffer.from(raw, "utf8");
  if (asBuf.length === 32) {
    return asBuf;
  }

  throw new Error(
    "TOKEN_ENCRYPTION_KEY must be a 64-char hex string (32 bytes) or exactly 32 UTF-8 bytes",
  );
}

export type EncryptedSecret = {
  ciphertext: string;
  iv: string;
  authTag: string;
  keyVersion?: number;
};

export type TokenAad = {
  userId: string;
  provider: string;
};

function aadBytes(aad?: TokenAad | null) {
  if (!aad) return null;
  return Buffer.from(`${aad.userId}:${aad.provider}`, "utf8");
}

export function encryptSecret(
  plaintext: string,
  aad?: TokenAad | null,
): EncryptedSecret {
  const key = getEncryptionKey();
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGO, key, iv);
  const binding = aadBytes(aad);
  if (binding) cipher.setAAD(binding);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return {
    ciphertext: encrypted.toString("base64"),
    iv: iv.toString("base64"),
    authTag: authTag.toString("base64"),
    keyVersion: CURRENT_TOKEN_KEY_VERSION,
  };
}

export function decryptSecret(
  payload: EncryptedSecret,
  aad?: TokenAad | null,
): string {
  const key = getEncryptionKey();
  const decipher = createDecipheriv(
    ALGO,
    key,
    Buffer.from(payload.iv, "base64"),
  );
  decipher.setAuthTag(Buffer.from(payload.authTag, "base64"));
  const binding = aadBytes(aad);
  if (binding) decipher.setAAD(binding);
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(payload.ciphertext, "base64")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

/**
 * Decrypt with AAD when present; fall back to legacy unbound ciphertext.
 */
export function decryptSecretCompat(
  payload: EncryptedSecret,
  aad: TokenAad,
): string {
  try {
    return decryptSecret(payload, aad);
  } catch {
    return decryptSecret(payload);
  }
}

export function tokenLastFour(token: string) {
  const trimmed = token.trim();
  if (trimmed.length <= 4) return trimmed;
  return trimmed.slice(-4);
}

export function fingerprintToken(token: string) {
  return createHash("sha256").update(token.trim()).digest("hex").slice(0, 16);
}
