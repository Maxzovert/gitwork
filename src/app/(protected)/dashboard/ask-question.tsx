"use client";

import React, { useEffect, useState } from "react";
import Image from "next/image";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useUser } from "@auth0/nextjs-auth0";
import { FileCode2, Loader2, Zap } from "lucide-react";
import { toast } from "sonner";

import useProjects from "@/hooks/use-projects";
import { api } from "@/trpc/react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ThemeSelect } from "@/components/ui/theme-select";
import { GitworkLogo } from "@/components/gitwork-logo";
import { BuyCreditsDialog } from "@/components/buy-credits-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { askQuestion } from "./action";
import { readStreamableValue } from "@ai-sdk/rsc";
import {
  FileReferences,
  type FileReference,
} from "@/components/file-references";
import { ProcessingWaitHint } from "@/components/processing-wait-hint";

export type { FileReference };
export { FileReferences };

function FileReferencesUpgradeHint({ className }: { className?: string }) {
  const [buyOpen, setBuyOpen] = useState(false);

  return (
    <>
      <div
        className={cn(
          "flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-dust bg-lifted px-4 py-3",
          className,
        )}
      >
        <div className="flex min-w-0 items-start gap-2.5">
          <FileCode2 className="mt-0.5 size-4 shrink-0 text-signal" aria-hidden />
          <div className="min-w-0">
            <p className="text-sm font-medium text-ink">
              Want to see file references?
            </p>
            <p className="mt-0.5 text-xs leading-relaxed text-slate">
              Upgrade to open the exact source files behind each answer.
            </p>
          </div>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-8 shrink-0 border-dust"
          onClick={() => setBuyOpen(true)}
        >
          <Zap className="size-3.5 text-signal" />
          Upgrade plan
        </Button>
      </div>
      <BuyCreditsDialog
        open={buyOpen}
        onOpenChange={setBuyOpen}
        defaultTab="plans"
      />
    </>
  );
}

export function MarkdownAnswer({ content }: { content: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={{
        h1: ({ children }) => (
          <h1 className="text-foreground mt-4 mb-2 text-xl font-semibold tracking-tight first:mt-0">
            {children}
          </h1>
        ),
        h2: ({ children }) => (
          <h2 className="text-foreground mt-4 mb-2 text-lg font-semibold tracking-tight">
            {children}
          </h2>
        ),
        h3: ({ children }) => (
          <h3 className="text-foreground mt-3 mb-1.5 text-base font-semibold">
            {children}
          </h3>
        ),
        p: ({ children }) => (
          <p className="text-foreground/90 mb-3 text-sm leading-7 last:mb-0">
            {children}
          </p>
        ),
        ul: ({ children }) => (
          <ul className="text-foreground/90 mb-3 list-disc space-y-1.5 pl-5 text-sm leading-6">
            {children}
          </ul>
        ),
        ol: ({ children }) => (
          <ol className="text-foreground/90 mb-3 list-decimal space-y-1.5 pl-5 text-sm leading-6">
            {children}
          </ol>
        ),
        li: ({ children }) => <li className="pl-0.5">{children}</li>,
        a: ({ href, children }) => (
          <a
            href={href}
            target="_blank"
            rel="noreferrer"
            className="text-primary font-medium underline-offset-4 hover:underline"
          >
            {children}
          </a>
        ),
        strong: ({ children }) => (
          <strong className="text-foreground font-semibold">{children}</strong>
        ),
        blockquote: ({ children }) => (
          <blockquote className="border-primary/40 text-muted-foreground mb-3 border-l-2 pl-3 text-sm italic">
            {children}
          </blockquote>
        ),
        code: ({ className, children, ...props }) => {
          const isBlock = Boolean(className?.includes("language-"));
          if (!isBlock) {
            return (
              <code
                className="bg-muted text-foreground rounded px-1.5 py-0.5 font-mono text-[0.8rem]"
                {...props}
              >
                {children}
              </code>
            );
          }
          return (
            <code
              className={cn("font-mono text-[0.8rem]", className)}
              {...props}
            >
              {children}
            </code>
          );
        },
        pre: ({ children }) => (
          <pre className="border-border mb-3 overflow-x-auto rounded-lg border bg-zinc-950 p-3 text-[0.8rem] leading-6 text-zinc-100">
            {children}
          </pre>
        ),
        table: ({ children }) => (
          <div className="mb-3 overflow-x-auto rounded-lg border">
            <table className="w-full text-left text-sm">{children}</table>
          </div>
        ),
        th: ({ children }) => (
          <th className="bg-muted/60 border-b px-3 py-2 font-medium">
            {children}
          </th>
        ),
        td: ({ children }) => (
          <td className="border-b px-3 py-2 align-top">{children}</td>
        ),
      }}
    >
      {content}
    </ReactMarkdown>
  );
}

type AskTurn = {
  question: string;
  answer: string;
  fileReferences: FileReference[];
};

type AskQuestionCardProps = {
  className?: string;
};

const AskQuestionCard = ({ className }: AskQuestionCardProps) => {
  const { user: auth0User } = useUser();
  const profile = api.settings.getProfile.useQuery(undefined, {
    staleTime: 60_000,
  });
  const credits = api.settings.getCredits.useQuery(undefined, {
    staleTime: 15_000,
  });
  const canViewFileReferences = Boolean(
    credits.data?.entitlements?.fileReferences,
  );
  const user = {
    picture: auth0User?.picture ?? profile.data?.picture ?? null,
  };
  const { project, projects, projectId, setProjectId } = useProjects();
  const utils = api.useUtils();

  const [question, setQuestion] = useState("");
  const [followUp, setFollowUp] = useState("");
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [turns, setTurns] = useState<AskTurn[]>([]);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [threadBranch, setThreadBranch] = useState<string | null>(null);
  const [streamingAnswer, setStreamingAnswer] = useState("");
  const [streamingQuestion, setStreamingQuestion] = useState("");
  const [streamingRefs, setStreamingRefs] = useState<FileReference[]>([]);
  const [selectedBranch, setSelectedBranch] = useState("");

  const membership = api.project.getMyMembership.useQuery(
    { projectId: project?.id ?? "" },
    { enabled: Boolean(project?.id) },
  );
  const indexingStatus = api.project.getIndexingStatus.useQuery(
    { projectId: project?.id ?? "" },
    {
      enabled: Boolean(project?.id),
      refetchInterval: 3000,
    },
  );
  const branches = api.project.getBranches.useQuery(
    {
      githubUrl: project?.githubUrl ?? "",
    },
    {
      enabled: Boolean(project?.githubUrl),
      retry: false,
    },
  );

  useEffect(() => {
    const active = indexingStatus.data?.project?.activeBranch;
    if (active) {
      setSelectedBranch(active);
    } else if (branches.data?.defaultBranch) {
      setSelectedBranch(branches.data.defaultBranch);
    } else {
      setSelectedBranch("");
    }
  }, [
    projectId,
    branches.data?.defaultBranch,
    indexingStatus.data?.project?.activeBranch,
  ]);

  const updateActiveBranch = api.project.updateActiveBranch.useMutation({
    onSuccess: () => {
      void indexingStatus.refetch();
      void utils.project.getProjects.invalidate();
    },
    onError: (err) => toast.error(err.message),
  });

  const onBranchChange = (branch: string) => {
    if (threadId) {
      toast.message("Start a new thread to change branch");
      return;
    }
    setSelectedBranch(branch);
    if (
      !project?.id ||
      membership.data?.role !== "OWNER" ||
      !branch ||
      branch === indexingStatus.data?.project?.activeBranch
    ) {
      return;
    }
    updateActiveBranch.mutate({ projectId: project.id, branch });
  };

  const resetThread = () => {
    setThreadId(null);
    setThreadBranch(null);
    setTurns([]);
    setStreamingAnswer("");
    setStreamingQuestion("");
    setStreamingRefs([]);
    setFollowUp("");
  };

  const runAsk = async (asked: string) => {
    if (!project?.id || !asked.trim()) return;

    setLoading(true);
    setOpen(true);
    setStreamingQuestion(asked);
    setStreamingAnswer("");
    setStreamingRefs([]);

    try {
      const result = await askQuestion({
        question: asked,
        projectId: project.id,
        threadId,
        branch: selectedBranch || null,
      });

      setThreadId(result.threadId);
      setThreadBranch(result.branch);

      const refs: FileReference[] = result.fileReferences.map((r) => ({
        filename: r.filename,
        sourceCode: r.sourcecode,
        summary: r.summary,
      }));
      setStreamingRefs(refs);

      let streamed = "";
      for await (const delta of readStreamableValue(result.output)) {
        if (delta) {
          streamed += delta;
          setStreamingAnswer(streamed);
        }
      }

      setTurns((prev) => [
        ...prev,
        {
          question: asked,
          answer: streamed,
          fileReferences: refs,
        },
      ]);
      setStreamingAnswer("");
      setStreamingQuestion("");
      setStreamingRefs([]);

      await Promise.all([
        utils.project.getQuestions.invalidate({ projectId: project.id }),
        utils.project.getThreads.invalidate({ projectId: project.id }),
        utils.settings.getCredits.invalidate(),
      ]);
    } catch (error) {
      console.error(error);
      const message =
        error instanceof Error ? error.message : "Failed to get an answer";
      toast.error(
        message.startsWith("Out of credits")
          ? message
          : "Failed to get an answer. Try again.",
      );
    } finally {
      setLoading(false);
    }
  };

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!project?.id || !question.trim()) return;
    if ((credits.data?.balance ?? 1) < 1) {
      toast.error("Out of credits. This question needs 1 credit.");
      return;
    }
    const asked = question.trim();
    setQuestion("");
    await runAsk(asked);
  };

  const onFollowUp = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!followUp.trim() || loading) return;
    if ((credits.data?.balance ?? 1) < 1) {
      toast.error("Out of credits. This question needs 1 credit.");
      return;
    }
    const asked = followUp.trim();
    setFollowUp("");
    await runAsk(asked);
  };

  const repoLabel = (p: { name: string; githubUrl: string }) => {
    try {
      const parts = p.githubUrl.replace(/\.git$/, "").split("/");
      const slug = parts.slice(-2).join("/");
      return slug || p.name;
    } catch {
      return p.name;
    }
  };

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next && !loading) {
            // keep thread for follow-ups when reopening via Ask again
          }
        }}
      >
        <DialogContent className="flex max-h-[88vh] w-full flex-col gap-0 overflow-hidden border-dust bg-white p-0 shadow-xl sm:max-w-4xl">
          {/* pr-* must beat sm:px — otherwise the absolute close X overlaps New thread */}
          <DialogHeader className="shrink-0 border-b border-dust bg-lifted px-5 py-4 pr-14 text-left sm:pl-6 sm:pr-16">
            <div className="flex items-start gap-3">
              <GitworkLogo size={34} className="mt-0.5 shrink-0" />
              <div className="min-w-0 flex-1">
                <DialogTitle className="font-display text-[15px] font-semibold tracking-[-0.02em] text-ink">
                  Codebase thread
                </DialogTitle>
                <DialogDescription className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-slate">
                  {threadBranch
                    ? `Branch ${threadBranch} · ${turns.length || 1} turn${(turns.length || 1) === 1 ? "" : "s"}`
                    : "Follow-ups stay on the same branch and file context"}
                </DialogDescription>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="mr-1 h-8 shrink-0 border-dust text-sm"
                disabled={loading}
                onClick={() => {
                  resetThread();
                  setOpen(false);
                }}
              >
                New thread
              </Button>
            </div>
          </DialogHeader>

          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto bg-canvas/40 px-5 py-5 sm:px-6">
            {turns.map((turn, index) => (
              <section key={`${turn.question}-${index}`} className="space-y-3">
                <div className="rounded-xl border border-dust bg-lifted px-4 py-3 text-sm font-medium text-ink">
                  {turn.question}
                </div>
                <div className="rounded-xl border border-dust bg-white px-4 py-4 shadow-sm">
                  <MarkdownAnswer content={turn.answer} />
                </div>
                {turn.fileReferences.length > 0 ? (
                  <details className="group">
                    <summary className="cursor-pointer text-[10px] font-semibold tracking-[0.16em] text-slate uppercase">
                      File references ({turn.fileReferences.length})
                    </summary>
                    <div className="mt-2">
                      <FileReferences
                        files={turn.fileReferences}
                        githubUrl={project?.githubUrl}
                        branch={threadBranch || selectedBranch || null}
                      />
                    </div>
                  </details>
                ) : null}
              </section>
            ))}

            {!loading &&
            turns.length > 0 &&
            !canViewFileReferences &&
            turns.every((turn) => turn.fileReferences.length === 0) ? (
              <FileReferencesUpgradeHint />
            ) : null}

            {loading ? (
              <section className="space-y-3">
                {streamingQuestion ? (
                  <div className="rounded-xl border border-dust bg-lifted px-4 py-3 text-sm font-medium text-ink">
                    {streamingQuestion}
                  </div>
                ) : null}
                {streamingAnswer ? (
                  <div className="rounded-xl border border-dust bg-white px-4 py-4 shadow-sm">
                    <MarkdownAnswer content={streamingAnswer} />
                    <span className="mt-3 inline-flex items-center gap-1.5 text-xs text-slate">
                      <Loader2 className="size-3 animate-spin text-signal" />
                      Streaming…
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center gap-2.5 rounded-xl border border-dashed border-dust bg-lifted px-4 py-7 text-sm text-slate">
                    <Loader2 className="size-4 animate-spin text-signal" />
                    Thinking through your codebase…
                  </div>
                )}
                <ProcessingWaitHint
                  active
                  upgradeAfterMs={8_000}
                  label={streamingAnswer ? "Streaming" : "Elapsed"}
                  className="px-1"
                />
                {streamingRefs.length > 0 ? (
                  <FileReferences
                    files={streamingRefs}
                    githubUrl={project?.githubUrl}
                    branch={threadBranch || selectedBranch || null}
                  />
                ) : !canViewFileReferences && streamingAnswer ? (
                  <FileReferencesUpgradeHint />
                ) : null}
              </section>
            ) : null}
          </div>

          <form
            onSubmit={onFollowUp}
            className="shrink-0 border-t border-dust bg-white px-5 py-3 sm:px-6"
          >
            <div className="relative">
              <Input
                value={followUp}
                onChange={(e) => setFollowUp(e.target.value)}
                placeholder="Ask a follow-up…"
                disabled={loading || !project?.id}
                className="h-11 rounded-full border-dust bg-white pr-24 text-sm"
              />
              <Button
                type="submit"
                size="sm"
                disabled={loading || !followUp.trim()}
                className="absolute top-1/2 right-1.5 h-8 -translate-y-1/2 rounded-full px-3"
              >
                Send
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <div
        className={cn(
          "relative flex h-full flex-col overflow-visible rounded-[28px] border border-ghost bg-[#f7f3ee] p-6 shadow-[0_18px_50px_-28px_rgba(40,28,18,0.35)]",
          className,
        )}
      >
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 z-0 overflow-hidden rounded-[28px]"
        >
          <div className="absolute -top-16 -left-10 size-56 rounded-full bg-[#e8c9a8]/45 blur-3xl" />
          <div className="absolute top-10 -right-16 size-64 rounded-full bg-[#d9b89a]/35 blur-3xl" />
          <div className="absolute -bottom-20 left-1/3 size-52 rounded-full bg-[#f0e0d0]/70 blur-3xl" />
        </div>

        <div className="relative z-10 flex flex-1 flex-col overflow-visible">
          <div className="mx-auto max-w-xl text-center">
            <h3 className="font-display text-2xl font-semibold tracking-[-0.03em] text-ink">
              Ask the codebase
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate">
              Ask anything about the indexed code. Follow-ups keep branch and
              file context. 1 credit per turn.
            </p>
          </div>

          <form
            onSubmit={onSubmit}
            className="relative z-20 mx-auto mt-6 flex w-full max-w-xl flex-col gap-4 overflow-visible"
          >
            <div className="flex items-center gap-3">
              {user?.picture ? (
                <Image
                  src={user.picture}
                  alt=""
                  width={40}
                  height={40}
                  className="size-10 shrink-0 rounded-full border border-white/80 shadow-sm"
                />
              ) : (
                <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-ink text-canvas shadow-sm">
                  <GitworkLogo size={22} />
                </div>
              )}
              <div className="relative min-w-0 flex-1">
                <Input
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="Write a question to codebase..."
                  disabled={loading || !project?.id}
                  className="h-12 rounded-full border-dust bg-white pr-24 text-sm text-ink shadow-sm placeholder:text-slate/70"
                />
                <Button
                  type="submit"
                  size="sm"
                  disabled={loading || !project?.id || !question.trim()}
                  className="absolute top-1/2 right-1.5 h-9 -translate-y-1/2 rounded-full px-4"
                >
                  {loading ? (
                    <>
                      <Loader2 className="size-3.5 animate-spin" />
                      Asking
                    </>
                  ) : (
                    "Ask"
                  )}
                </Button>
              </div>
            </div>

            <div className="relative z-30 flex flex-wrap items-center gap-2 overflow-visible">
              <ThemeSelect
                id="ask-repo"
                aria-label="Repository"
                value={projectId ?? ""}
                onChange={setProjectId}
                disabled={!projects?.length}
                className="min-w-[11rem]"
                placeholder="Select repository"
                options={(projects ?? []).map((p) => ({
                  value: p.id,
                  label: repoLabel(p),
                }))}
              />
              <ThemeSelect
                id="ask-branch"
                aria-label="Branch"
                value={selectedBranch}
                onChange={onBranchChange}
                disabled={
                  Boolean(threadId) ||
                  !branches.data?.branches?.length ||
                  updateActiveBranch.isPending
                }
                className="min-w-[8.5rem]"
                placeholder={
                  branches.isFetching ? "Loading branches…" : "No branches"
                }
                options={(branches.data?.branches ?? []).map((branchName) => ({
                  value: branchName,
                  label: branchName,
                }))}
              />
            </div>
          </form>
        </div>
      </div>
    </>
  );
};

export default AskQuestionCard;
