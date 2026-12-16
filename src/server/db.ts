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
