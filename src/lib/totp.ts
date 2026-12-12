import { randomBytes } from "crypto";
import { compare, hash } from "bcryptjs";
import { generateSecret, generateURI, verify } from "otplib";
import QRCode from "qrcode";

import {
  decryptSecret,
  encryptSecret,
  type EncryptedSecret,
} from "@/lib/token-crypto";

const BACKUP_COUNT = 8;
const ISSUER = "Gitwork";

export function createTotpSecret() {
  return generateSecret();
}

export function totpAuthUri(secret: string, email: string) {
  return generateURI({
    issuer: ISSUER,
    label: email,
    secret,
  });
}

export async function totpQrDataUrl(secret: string, email: string) {
  return QRCode.toDataURL(totpAuthUri(secret, email), {
    errorCorrectionLevel: "M",
    margin: 1,
    width: 220,
  });
}

export async function verifyTotpCode(secret: string, token: string) {
  const cleaned = token.replace(/\s+/g, "");
  if (!/^\d{6}$/.test(cleaned)) return false;
  const result = await verify({ secret, token: cleaned });
  return Boolean(result.valid);
}

export function encryptTotpSecret(secret: string, userId: string) {
  return JSON.stringify(
    encryptSecret(secret, { userId, provider: "TOTP" }),
  );
}

export function decryptTotpSecret(enc: string, userId: string) {
  const payload = JSON.parse(enc) as EncryptedSecret;
  return decryptSecret(payload, { userId, provider: "TOTP" });
}

export async function createBackupCodes() {
  const codes: string[] = [];
  for (let i = 0; i < BACKUP_COUNT; i++) {
    codes.push(randomBytes(5).toString("hex"));
  }
  const hashes = await Promise.all(codes.map((code) => hash(code, 10)));
  return { codes, hashes };
}

export async function consumeBackupCode(
  code: string,
  hashes: string[],
): Promise<{ ok: true; remaining: string[] } | { ok: false }> {
  const cleaned = code.trim().toLowerCase().replace(/\s+/g, "");
  if (!cleaned) return { ok: false };
  for (let i = 0; i < hashes.length; i++) {
    const candidate = hashes[i]!;
    if (await compare(cleaned, candidate)) {
      return {
        ok: true,
        remaining: hashes.filter((_, index) => index !== i),
      };
    }
  }
  return { ok: false };
}
