-- CreateTable
CREATE TABLE "GeminiApiUsage" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "model" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "promptTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "totalTokens" INTEGER NOT NULL DEFAULT 0,
    "costMicroUsd" INTEGER NOT NULL DEFAULT 0,
    "estimated" BOOLEAN NOT NULL DEFAULT false,
    "ok" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "GeminiApiUsage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "GeminiApiUsage_createdAt_idx" ON "GeminiApiUsage"("createdAt");

-- CreateIndex
CREATE INDEX "GeminiApiUsage_model_idx" ON "GeminiApiUsage"("model");

-- CreateIndex
CREATE INDEX "GeminiApiUsage_purpose_idx" ON "GeminiApiUsage"("purpose");
