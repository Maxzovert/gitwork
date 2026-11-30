"use server";

import { streamText, type ModelMessage } from "ai";
import { createStreamableValue } from "@ai-sdk/rsc";
import { createGoogleGenerativeAI } from "@ai-sdk/google";

import { getSessionUser } from "@/lib/auth0";
import {
  CREDIT_COSTS,
  InsufficientCreditsError,
  refundCredits,
  spendCredits,
} from "@/lib/credits";
import { generateEmbeddings } from "@/lib/gemini";
import { backfillNullEmbeddings } from "@/lib/github-loader";
import { db } from "@/server/db";

const google = createGoogleGenerativeAI({
  apiKey: process.env.GEMINI_API_KEY,
});

const MAX_FILE_CHARS = 6000;
const MAX_HISTORY_TURNS = 8;

type SourceMatch = {
  filename: string;
  sourcecode: string;
  summary: string;
};

export type AskQuestionResult = {
  output: ReturnType<typeof createStreamableValue<string>>["value"];
  fileReferences: SourceMatch[];
  threadId: string;
  turnIndex: number;
  branch: string;
};

async function getProjectBranch(projectId: string, branchOverride?: string | null) {
  if (branchOverride?.trim()) {
    return branchOverride.trim();
  }
  const project = await db.project.findUnique({
    where: { id: projectId },
    select: {
      activeBranch: true,
      defaultBranch: true,
    },
  });
  return project?.activeBranch ?? project?.defaultBranch ?? null;
}

const STOP_WORDS = new Set([
  "a",
  "an",
  "the",
  "is",
  "are",
  "was",
  "were",
  "be",
  "been",
  "being",
  "to",
  "of",
  "in",
  "on",
  "for",
  "with",
  "as",
  "by",
  "at",
  "from",
  "or",
  "and",
  "how",
  "what",
  "where",
  "when",
  "why",
  "which",
  "who",
  "does",
  "do",
  "did",
  "can",
  "could",
  "should",
  "would",
  "will",
  "this",
  "that",
  "these",
  "those",
  "it",
  "its",
  "my",
  "me",
  "we",
  "you",
  "your",
  "our",
  "please",
  "tell",
  "about",
  "working",
  "work",
  "works",
  "functionality",
  "code",
  "file",
  "files",
  "show",
  "find",
  "explain",
]);

function extractSearchTerms(question: string): string[] {
  const tokens = question
    .toLowerCase()
    .replace(/[^a-z0-9_./+\-]+/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));

  const unique = [...new Set(tokens)];
  return unique.slice(0, 6);
}

function mergeUnique(primary: SourceMatch[], secondary: SourceMatch[], limit = 10) {
  const seen = new Set<string>();
  const out: SourceMatch[] = [];
  for (const row of [...primary, ...secondary]) {
    if (seen.has(row.filename)) continue;
    seen.add(row.filename);
    out.push(row);
    if (out.length >= limit) break;
  }
  return out;
}

function truncateSource(code: string) {
  if (code.length <= MAX_FILE_CHARS) return code;
  return `${code.slice(0, MAX_FILE_CHARS)}\n\n/* …truncated… */`;
}

async function searchByKeywords(
  projectId: string,
  terms: string[],
  branch?: string | null,
) {
  if (!terms.length) return [] as SourceMatch[];
  const resolvedBranch = await getProjectBranch(projectId, branch);

  const rows: SourceMatch[] = [];
  for (const term of terms) {
    const pattern = `%${term}%`;
    const hits = (await db.$queryRawUnsafe(
      `
      SELECT "filename", "sourcecode", "summary"
      FROM "SourceCodeEmbeddings"
      WHERE "projectId" = $1
        AND ($3::text IS NULL OR "branch" = $3)
        AND (
          "filename" ILIKE $2
          OR "sourcecode" ILIKE $2
          OR "summary" ILIKE $2
        )
      LIMIT 10
      `,
      projectId,
      pattern,
      resolvedBranch,
    )) as SourceMatch[];
    rows.push(...hits);
  }
  return mergeUnique(rows, [], 10);
}

async function searchByVector(
  projectId: string,
  vectorQuery: string,
  branch?: string | null,
) {
  const resolvedBranch = await getProjectBranch(projectId, branch);
  return (await db.$queryRawUnsafe(
    `
    SELECT "filename", "sourcecode", "summary"
    FROM "SourceCodeEmbeddings"
    WHERE "projectId" = $1
      AND ($3::text IS NULL OR "branch" = $3)
      AND "summaryEmbeddings" IS NOT NULL
    ORDER BY "summaryEmbeddings" <=> $2::vector
    LIMIT 10
    `,
    projectId,
    vectorQuery,
    resolvedBranch,
  )) as SourceMatch[];
}

async function searchSimilarFiles(
  projectId: string,
  question: string,
  vectorQuery: string,
  branch?: string | null,
) {
  const terms = extractSearchTerms(question);
  const [keywordHits, vectorHits] = await Promise.all([
    searchByKeywords(projectId, terms, branch),
    searchByVector(projectId, vectorQuery, branch),
  ]);

  console.log(
    `askQuestion search terms=${JSON.stringify(terms)} keywordHits=${keywordHits.length} vectorHits=${vectorHits.length}`,
  );

  return mergeUnique(keywordHits, vectorHits, 10);
}

async function loadPinnedFiles(
  projectId: string,
  branch: string,
  filenames: string[],
) {
  if (!filenames.length) return [] as SourceMatch[];
  const rows = await db.sourceCodeEmbeddings.findMany({
    where: {
      projectId,
      branch,
      filename: { in: filenames },
    },
    select: {
      filename: true,
      sourcecode: true,
      summary: true,
    },
  });
  return rows;
}

function buildSearchQuery(
  question: string,
  priorQuestions: string[],
): string {
  if (!priorQuestions.length) return question;
  if (question.trim().split(/\s+/).length >= 8) return question;
  const prev = priorQuestions[priorQuestions.length - 1] ?? "";
  return `${prev}\n${question}`;
}

export async function askQuestion(params: {
  question: string;
  projectId: string;
  threadId?: string | null;
  branch?: string | null;
}): Promise<AskQuestionResult> {
  const question = params.question.trim();
  if (!question) {
    throw new Error("Question is required");
  }

  const sessionUser = await getSessionUser();
  const userId = sessionUser?.userId;
  if (!userId) {
    throw new Error("Unauthorized");
  }

  const membership = await db.userToProject.findFirst({
    where: {
      userId,
      projectId: params.projectId,
      project: { deletedAt: null },
    },
  });
  if (!membership) {
    throw new Error("You are not a member of this project");
  }

  let thread =
    params.threadId
      ? await db.questionThread.findFirst({
          where: {
            id: params.threadId,
            projectId: params.projectId,
          },
          include: {
            questions: {
              orderBy: { turnIndex: "asc" },
              take: MAX_HISTORY_TURNS,
            },
          },
        })
      : null;

  if (params.threadId && !thread) {
    throw new Error("Thread not found");
  }

  const branch =
    thread?.branch ??
    (await getProjectBranch(params.projectId, params.branch)) ??
    "main";

  const priorTurns = thread?.questions ?? [];
  const turnIndex = priorTurns.length;

  if (!thread) {
    thread = await db.questionThread.create({
      data: {
        title: question.slice(0, 120),
        branch,
        projectId: params.projectId,
        userId,
      },
      include: {
        questions: {
          orderBy: { turnIndex: "asc" },
          take: MAX_HISTORY_TURNS,
        },
      },
    });
  }

  let spent = 0;
  try {
    await spendCredits({
      userId,
      amount: CREDIT_COSTS.QA,
      reason: "QA",
      projectId: params.projectId,
      referenceId: thread.id,
    });
    spent = CREDIT_COSTS.QA;
  } catch (error) {
    if (error instanceof InsufficientCreditsError) {
      throw error;
    }
    throw error;
  }

  const stream = createStreamableValue<string>("");

  const searchText = buildSearchQuery(
    question,
    priorTurns.map((t) => t.question),
  );

  let result: SourceMatch[] = [];

  try {
    const queryVector = await generateEmbeddings(searchText);
    const vectorQuery = `[${queryVector.join(",")}]`;

    result = await searchSimilarFiles(
      params.projectId,
      searchText,
      vectorQuery,
      branch,
    );

    if (!result.length) {
      const filled = await backfillNullEmbeddings(params.projectId);
      if (filled > 0) {
        result = await searchSimilarFiles(
          params.projectId,
          searchText,
          vectorQuery,
          branch,
        );
      }
    }

    const pinnedNames: string[] = [];
    for (const turn of priorTurns.slice(-2)) {
      const refs = turn.fileReference;
      if (!Array.isArray(refs)) continue;
      for (const ref of refs) {
        if (
          ref &&
          typeof ref === "object" &&
          "filename" in ref &&
          typeof (ref as { filename: unknown }).filename === "string"
        ) {
          pinnedNames.push((ref as { filename: string }).filename);
        }
      }
    }

    const pinned = await loadPinnedFiles(
      params.projectId,
      branch,
      [...new Set(pinnedNames)].slice(0, 6),
    );
    result = mergeUnique(pinned, result, 12);
  } catch (error) {
    if (spent > 0) {
      await refundCredits({
        userId,
        amount: spent,
        projectId: params.projectId,
        referenceId: thread.id,
      }).catch(() => undefined);
    }
    throw error;
  }

  let context = "";
  for (const doc of result) {
    context += `source: ${doc.filename}\ncode content: ${truncateSource(doc.sourcecode)}\nsummary of file: ${doc.summary}\n\n`;
  }

  if (!context.trim()) {
    console.warn(
      `askQuestion: no embeddings found for project ${params.projectId}. Re-index the repo.`,
    );
  }

  const historyMessages: ModelMessage[] = [];
  for (const turn of priorTurns) {
    historyMessages.push({ role: "user", content: turn.question });
    historyMessages.push({ role: "assistant", content: turn.answer });
  }
  historyMessages.push({ role: "user", content: question });

  const fileRefsForSave = result.map((r) => ({
    filename: r.filename,
    sourceCode: truncateSource(r.sourcecode),
    summary: r.summary,
  }));

  const threadId = thread.id;

  (async () => {
    let fullAnswer = "";
    try {
      const { textStream } = streamText({
        model: google("gemini-3.1-flash-lite-preview"),
        system: `You are an AI code assistant who answers questions about the codebase. Your target audience is a technical intern who is looking to understand the codebase.
Be friendly, precise, and cite filenames from the context when relevant.
If the context does not provide the answer and conversation history also does not, say you don't know.
You may use prior conversation turns to resolve follow-ups like "where is that called?".
START CONTEXT BLOCK
${context}
END OF CONTEXT BLOCK`,
        messages: historyMessages,
      });

      for await (const delta of textStream) {
        fullAnswer += delta;
        stream.update(delta);
      }

      await db.question.create({
        data: {
          question,
          answer: fullAnswer,
          fileReference: fileRefsForSave,
          projectId: params.projectId,
          userId,
          threadId,
          turnIndex,
          branch,
        },
      });

      await db.questionThread.update({
        where: { id: threadId },
        data: { updatedAt: new Date() },
      });

      stream.done();
    } catch (error) {
      console.error("askQuestion stream failed:", error);
      if (spent > 0 && !fullAnswer.trim()) {
        await refundCredits({
          userId,
          amount: spent,
          projectId: params.projectId,
          referenceId: threadId,
        }).catch(() => undefined);
      }
      stream.error(error);
    }
  })();

  return {
    output: stream.value,
    fileReferences: result,
    threadId,
    turnIndex,
    branch,
  };
}
