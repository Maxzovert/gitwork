import { PrismaClient } from "@prisma/client";

import { env } from "@/env";

const createPrismaClient = () =>
  new PrismaClient({
    log:
      env.NODE_ENV === "development" ? ["query", "error", "warn"] : ["error"],
  });

const globalForPrisma = globalThis as unknown as {
  prismaGitworkV2: ReturnType<typeof createPrismaClient> | undefined;
};

export const db = globalForPrisma.prismaGitworkV2 ?? createPrismaClient();

if (env.NODE_ENV !== "production") globalForPrisma.prismaGitworkV2 = db;

function isTransientDbError(error: unknown) {
  const code =
    error && typeof error === "object" && "code" in error
      ? String((error as { code?: unknown }).code ?? "")
      : "";
  const message = error instanceof Error ? error.message : String(error);
  return (
    code === "P1001" ||
    code === "P1002" ||
    code === "P1017" ||
    /closed the connection|connection terminated|ECONNRESET|EPIPE|Can't reach database server/i.test(
      message,
    )
  );
}

/** Neon drops idle sockets during long index runs. Drop the dead client and try again. */
export async function withDbRetry<T>(
  run: () => Promise<T>,
  attempts = 3,
): Promise<T> {
  let last: unknown;
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      return await run();
    } catch (error) {
      last = error;
      if (attempt === attempts - 1 || !isTransientDbError(error)) throw error;
      await db.$disconnect().catch(() => undefined);
      await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
    }
  }
  throw last;
}
