import type { PrismaClient } from "@prisma/client";

import { encryptSecret, tokenLastFour } from "@/lib/token-crypto";

const OAUTH_TOKEN_NAME = "GitHub OAuth";

/**
 * Persist a GitHub access token encrypted at rest (AES-256-GCM).
 * Never store or return plaintext. Newest GITHUB row wins for reads.
 */
export async function upsertEncryptedGithubToken(
  db: PrismaClient,
  userId: string,
  accessToken: string,
  name: string = OAUTH_TOKEN_NAME,
) {
  const token = accessToken.trim();
  if (token.length < 8) {
    throw new Error("Invalid GitHub access token");
  }

  const encrypted = encryptSecret(token, { userId, provider: "GITHUB" });
  const lastFour = tokenLastFour(token);

  // Atomic replace so a failed create does not leave the user without a token.
  return await db.$transaction(async (tx) => {
    await tx.userApiToken.deleteMany({
      where: {
        userId,
        provider: "GITHUB",
        name: OAUTH_TOKEN_NAME,
      },
    });

    return await tx.userApiToken.create({
      data: {
        userId,
        name,
        provider: "GITHUB",
        lastFour,
        ciphertext: encrypted.ciphertext,
        iv: encrypted.iv,
        authTag: encrypted.authTag,
        keyVersion: encrypted.keyVersion ?? 1,
      },
      select: {
        id: true,
        name: true,
        provider: true,
        lastFour: true,
        createdAt: true,
      },
    });
  });
}
