ALTER TYPE "EmbeddingProvider" ADD VALUE IF NOT EXISTS 'JINA';

ALTER TABLE "SourceCodeEmbeddings"
ADD COLUMN IF NOT EXISTS "jinaEmbeddings" vector(1024);
