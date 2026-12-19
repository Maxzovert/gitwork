import { Prisma, type PlanTier } from "@prisma/client";

import { jinaEmbed } from "@/lib/ai/jina";
import { resolveProjectOwnerPlan } from "@/lib/credits";
import {
  chooseEmbeddingProvider,
  embedWithProvider,
  embeddingColumn,
  embeddingDims,
  type EmbeddingProviderId,
} from "@/lib/embedding-provider";
import { generateEmbeddings } from "@/lib/gemini";
import { db } from "@/server/db";

export async function embedForProvider(
  provider: EmbeddingProviderId,
  text: string,
  inputType: "query" | "document",
) {
  return embedWithProvider({
    provider,
    text,
    embedders: {
      gemini: (value) => generateEmbeddings(value),
      jina: (value) => jinaEmbed(value, inputType),
    },
  });
}

export async function getProjectEmbeddingProvider(
  projectId: string,
): Promise<EmbeddingProviderId> {
  const project = await db.project.findUnique({
    where: { id: projectId },
    select: { embeddingProvider: true },
  });
  return project?.embeddingProvider ?? "GEMINI";
}

/** First index chooses the provider. Later indexes, including a full reindex, keep it. */
export async function ensureProjectEmbeddingProvider(projectId: string) {
  const project = await db.project.findUnique({
    where: { id: projectId },
    select: {
      embeddingProvider: true,
      lastIndexedAt: true,
      lastIndexedCommitSha: true,
    },
  });

  const needsChoice = !project?.embeddingProvider;
  const embeddingCount =
    needsChoice && !project?.lastIndexedAt && !project?.lastIndexedCommitSha
      ? await db.sourceCodeEmbeddings.count({ where: { projectId } })
      : 0;
  const alreadyIndexed = Boolean(
    project?.lastIndexedAt || project?.lastIndexedCommitSha || embeddingCount > 0,
  );
  const ownerPlan: PlanTier =
    needsChoice && !alreadyIndexed
      ? await resolveProjectOwnerPlan(projectId)
      : "FREE";

  const chosen = chooseEmbeddingProvider({
    current: project?.embeddingProvider,
    ownerPlan,
    alreadyIndexed,
  });

  if (project && project.embeddingProvider !== chosen) {
    await db.project.update({
      where: { id: projectId },
      data: { embeddingProvider: chosen },
    });
    if (project.embeddingProvider === "VOYAGE" && chosen === "JINA") {
      await db.sourceCodeEmbeddings.updateMany({
        where: { projectId },
        data: { contentHash: null },
      });
    }
  }
  return chosen;
}

export async function saveEmbedding(
  id: string,
  provider: EmbeddingProviderId,
  embedding: number[],
) {
  const dims = embeddingDims(provider);
  if (embedding.length !== dims) {
    throw new Error(
      `Expected ${dims}-dim embedding, got ${embedding.length} for id ${id}`,
    );
  }
  if (embedding.some((value) => !Number.isFinite(value))) {
    throw new Error(`Embedding contained a non-finite number for id ${id}`);
  }

  const vectorLiteral = `[${embedding.map(Number).join(",")}]`;
  const vectorSql = Prisma.raw(`'${vectorLiteral}'::vector`);
  const column = embeddingColumn(provider);
  if (column === "jinaEmbeddings") {
    await db.$executeRaw`
      UPDATE "SourceCodeEmbeddings"
      SET "jinaEmbeddings" = ${vectorSql}
      WHERE id = ${id}
    `;
  } else {
    await db.$executeRaw`
      UPDATE "SourceCodeEmbeddings"
      SET "summaryEmbeddings" = ${vectorSql}
      WHERE id = ${id}
    `;
  }
  const check = (await db.$queryRawUnsafe(
    `SELECT ("${column}" IS NOT NULL) AS ok
     FROM "SourceCodeEmbeddings"
     WHERE id = $1`,
    id,
  )) as Array<{ ok: boolean }>;

  if (!check[0]?.ok) {
    throw new Error(`Embedding write did not persist for id ${id}`);
  }
}
