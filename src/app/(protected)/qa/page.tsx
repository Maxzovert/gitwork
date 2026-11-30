"use client";

import React, { useState } from "react";
import Image from "next/image";
import { ChevronRight, MessageSquareText } from "lucide-react";

import useProjects from "@/hooks/use-projects";
import { api } from "@/trpc/react";
import { cn } from "@/lib/utils";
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
  const [hoveredThreadId, setHoveredThreadId] = useState<string | null>(null);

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
              {threads.map((thread) => {
                const questions = thread.questions ?? [];
                const followUps = questions.slice(1);
                const canExpand = followUps.length > 0;
                const expanded =
                  hoveredThreadId === thread.id && canExpand;
                const preview =
                  questions[0]?.question?.trim() || thread.title;

                return (
                  <button
                    key={thread.id}
                    type="button"
                    onClick={() => {
                      setSelectedThreadId(thread.id);
                      setOpen(true);
                    }}
                    onMouseEnter={() =>
                      canExpand && setHoveredThreadId(thread.id)
                    }
                    onMouseLeave={() => setHoveredThreadId(null)}
                    onFocus={() =>
                      canExpand && setHoveredThreadId(thread.id)
                    }
                    onBlur={() => setHoveredThreadId(null)}
                    className={cn(
                      "border-border bg-card group w-full rounded-xl border p-4 text-left transition-all",
                      "hover:border-primary/35 hover:shadow-md focus-visible:border-primary/35 focus-visible:shadow-md focus-visible:outline-none",
                    )}
                  >
                    <div className="flex items-start gap-4">
                      {thread.user.imageUrl ? (
                        <Image
                          src={thread.user.imageUrl}
                          alt=""
                          className="mt-0.5 size-9 shrink-0 rounded-full ring-2 ring-background"
                          height={36}
                          width={36}
                        />
                      ) : (
                        <div className="bg-muted mt-0.5 size-9 shrink-0 rounded-full" />
                      )}
                      <div className="min-w-0 flex-1">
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
                        <p
                          className={cn(
                            "text-muted-foreground mt-0.5 text-sm transition-colors",
                            expanded
                              ? "text-foreground"
                              : "group-hover:text-foreground line-clamp-2",
                          )}
                        >
                          {preview}
                        </p>
                      </div>
                    </div>

                    {canExpand ? (
                      <div
                        className={cn(
                          "grid transition-[grid-template-rows,opacity] duration-200 ease-out",
                          expanded
                            ? "mt-3 grid-rows-[1fr] opacity-100"
                            : "grid-rows-[0fr] opacity-0",
                        )}
                        aria-hidden={!expanded}
                      >
                        <div className="overflow-hidden">
                          <ul className="border-border/80 ml-4 space-y-0 border-l pl-4 sm:ml-11">
                            {followUps.map((q, index) => (
                              <li
                                key={q.id}
                                className="relative py-2 first:pt-1 last:pb-0"
                              >
                                <span
                                  aria-hidden
                                  className="bg-border absolute top-3.5 -left-[1.125rem] size-2 rounded-full"
                                />
                                <div className="flex items-start gap-2">
                                  <ChevronRight className="text-muted-foreground mt-0.5 size-3.5 shrink-0 opacity-70" />
                                  <div className="min-w-0">
                                    <p className="text-muted-foreground text-[10px] font-semibold tracking-[0.12em] uppercase">
                                      Q{index + 2}
                                    </p>
                                    <p className="text-foreground mt-0.5 text-sm leading-snug">
                                      {q.question}
                                    </p>
                                  </div>
                                </div>
                              </li>
                            ))}
                          </ul>
                          <p className="text-muted-foreground mt-2 pl-4 text-[11px] sm:pl-11">
                            Click to open full answers
                          </p>
                        </div>
                      </div>
                    ) : null}
                  </button>
                );
              })}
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
