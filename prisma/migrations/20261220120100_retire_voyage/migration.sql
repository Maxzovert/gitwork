UPDATE "Project"
SET "embeddingProvider" = 'JINA'
WHERE "embeddingProvider" = 'VOYAGE';

UPDATE "SourceCodeEmbeddings" AS embedding
SET "contentHash" = NULL
FROM "Project" AS project
WHERE embedding."projectId" = project.id
  AND project."embeddingProvider" = 'JINA'
  AND embedding."voyageEmbeddings" IS NOT NULL
  AND embedding."jinaEmbeddings" IS NULL;

DROP INDEX IF EXISTS "SourceCodeEmbeddings_voyageEmbeddings_hnsw";

ALTER TABLE "SourceCodeEmbeddings" DROP COLUMN IF EXISTS "voyageEmbeddings";

CREATE INDEX IF NOT EXISTS "SourceCodeEmbeddings_jinaEmbeddings_hnsw"
ON "SourceCodeEmbeddings"
USING hnsw ("jinaEmbeddings" vector_cosine_ops);
