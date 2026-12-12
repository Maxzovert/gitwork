-- CreateEnum
CREATE TYPE "EmbeddingProvider" AS ENUM ('GEMINI', 'VOYAGE');

-- AlterTable
ALTER TABLE "Project" ADD COLUMN "embeddingProvider" "EmbeddingProvider";

-- AlterTable
ALTER TABLE "SourceCodeEmbeddings" ADD COLUMN "voyageEmbeddings" vector(1024),
ADD COLUMN "imports" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "symbols" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- Existing repos stay on Gemini, including ones indexed before this column existed.
UPDATE "Project" AS p
SET "embeddingProvider" = 'GEMINI'
WHERE p."embeddingProvider" IS NULL
  AND (
    p."lastIndexedAt" IS NOT NULL
    OR p."lastIndexedCommitSha" IS NOT NULL
    OR EXISTS (
      SELECT 1
      FROM "SourceCodeEmbeddings" AS e
      WHERE e."projectId" = p.id
    )
  );
