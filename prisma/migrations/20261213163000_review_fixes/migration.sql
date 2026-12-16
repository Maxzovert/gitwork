-- HNSW indexes for plan retrieval. Prisma db push does not create these.
CREATE INDEX IF NOT EXISTS "SourceCodeEmbeddings_summaryEmbeddings_hnsw"
ON "SourceCodeEmbeddings"
USING hnsw ("summaryEmbeddings" vector_cosine_ops);

CREATE INDEX IF NOT EXISTS "SourceCodeEmbeddings_voyageEmbeddings_hnsw"
ON "SourceCodeEmbeddings"
USING hnsw ("voyageEmbeddings" vector_cosine_ops);
