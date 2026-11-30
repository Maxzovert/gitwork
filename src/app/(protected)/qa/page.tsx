"use client";

import React, { useState } from "react";
import Image from "next/image";
import { MessageSquareText } from "lucide-react";

import useProjects from "@/hooks/use-projects";
import { api } from "@/trpc/react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import AskQuestionCard, {
  FileReferences,
  MarkdownAnswer,
  type FileReference,
} from "../dashboard/ask-question";

function parseFileReferences(value: unknown): FileReference[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (item): item is FileReference =>
        typeof item === "object" &&
        item !== null &&
        "filename" in item &&
        "sourceCode" in item &&
        typeof item.filename === "string" &&
        typeof item.sourceCode === "string",
    )
    .map((item) => ({
      filename: item.filename,
      sourceCode: item.sourceCode,
      summary: typeof item.summary === "string" ? item.summary : "",
    }));
}

function userDisplayName(user: {
  firstName: string | null;
  lastName: string | null;
}) {
  const name = [user.firstName, user.lastName].filter(Boolean).join(" ");
  return name || "User";
}

const QAPage = () => {
  const { projectId, project } = useProjects();
  const { data: threads, isLoading } = api.project.getThreads.useQuery(
    { projectId: projectId ?? "", take: 50 },
    { enabled: Boolean(projectId) },
  );
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const threadQuery = api.project.getThread.useQuery(
    { threadId: selectedThreadId ?? "" },
    { enabled: Boolean(selectedThreadId) && open },
  );

  return (
    <div className="space-y-8">
      <PageHeader
        title="Q&A"
        description="Ask the codebase in multi-turn threads. Answers are shared with everyone on the project."
      />

      <AskQuestionCard />

      <section className="space-y-4">
        <h2 className="font-display text-foreground text-lg font-semibold tracking-tight">
          Threads
        </h2>

        <Sheet open={open} onOpenChange={setOpen}>
          {isLoading ? (
            <div className="flex flex-col gap-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-20 w-full rounded-xl" />
              ))}
            </div>
          ) : threads?.length ? (
            <div className="flex flex-col gap-2">
              {threads.map((thread) => (
                <button
                  key={thread.id}
                  type="button"
                  onClick={() => {
                    setSelectedThreadId(thread.id);
                    setOpen(true);
                  }}
                  className="border-border bg-card hover:border-primary/35 group flex w-full items-center gap-4 rounded-xl border p-4 text-left transition-all hover:shadow-md"
                >
                  {thread.user.imageUrl ? (
                    <Image
                      src={thread.user.imageUrl}
                      alt=""
                      className="size-9 rounded-full ring-2 ring-background"
                      height={36}
                      width={36}
                    />
                  ) : (
                    <div className="bg-muted size-9 rounded-full" />
                  )}
                  <div className="flex min-w-0 flex-col text-left">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-foreground text-sm font-semibold">
                        {userDisplayName(thread.user)}
                      </p>
                      <p className="text-muted-foreground text-xs">
                        {thread.updatedAt.toLocaleDateString()} ·{" "}
                        {thread._count.questions} turn
                        {thread._count.questions === 1 ? "" : "s"} ·{" "}
                        {thread.branch}
                      </p>
                    </div>
                    <p className="text-muted-foreground group-hover:text-foreground mt-0.5 line-clamp-2 text-sm transition-colors">
                      {thread.title}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={MessageSquareText}
              title="No threads yet"
              description="Ask a question above to start a shared thread."
            />
          )}

          {selectedThreadId ? (
            <SheetContent className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-[82vw]">
              <SheetHeader className="bg-muted/30 shrink-0 border-b px-6 py-5 text-left">
                <SheetTitle className="font-display text-lg leading-snug font-semibold">
                  {threadQuery.data?.title ?? "Thread"}
                </SheetTitle>
              </SheetHeader>
              <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-6 py-6">
                {threadQuery.isLoading ? (
                  <Skeleton className="h-40 w-full rounded-xl" />
                ) : (
                  threadQuery.data?.questions.map((turn) => (
                    <section key={turn.id} className="space-y-3">
                      <div className="bg-muted/40 rounded-xl border px-4 py-3 text-sm font-medium">
                        {turn.question}
                      </div>
                      <div className="bg-card rounded-xl border px-4 py-4">
                        <MarkdownAnswer content={turn.answer} />
                      </div>
                      <FileReferences
                        files={parseFileReferences(turn.fileReference)}
                        githubUrl={project?.githubUrl}
                        branch={
                          threadQuery.data.branch ||
                          turn.branch ||
                          project?.activeBranch ||
                          project?.defaultBranch ||
                          null
                        }
                      />
                    </section>
                  ))
                )}
              </div>
            </SheetContent>
          ) : null}
        </Sheet>
      </section>
    </div>
  );
};

export default QAPage;
