"use client";

import React, { useEffect, useState } from "react";
import {
  CalendarDays,
  Clock,
  FileText,
  GitBranch,
  Layers,
  RefreshCw,
  Square,
} from "lucide-react";
import { toast } from "sonner";

import useProjects from "@/hooks/use-projects";
import { api } from "@/trpc/react";
import { formatDateAndTime } from "@/lib/format-datetime";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ThemeSelect } from "@/components/ui/theme-select";
import { StatusBadge } from "@/components/status-badge";
import { ProcessingWaitHint } from "@/components/processing-wait-hint";

export default function IndexingPanel({ className }: { className?: string }) {
  const { project } = useProjects();
  const utils = api.useUtils();

  const membership = api.project.getMyMembership.useQuery(
    { projectId: project?.id ?? "" },
    { enabled: Boolean(project?.id) },
  );
  const indexingStatus = api.project.getIndexingStatus.useQuery(
    { projectId: project?.id ?? "" },
    {
      enabled: Boolean(project?.id),
      refetchInterval: (query) => {
        const status = query.state.data?.job?.status;
        return status === "QUEUED" || status === "PROCESSING" ? 1000 : false;
      },
    },
  );
  const branches = api.project.getBranches.useQuery(
    { githubUrl: project?.githubUrl ?? "" },
    {
      enabled: Boolean(project?.githubUrl),
      retry: false,
    },
  );

  const [selectedBranch, setSelectedBranch] = useState("");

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
    project?.id,
    branches.data?.defaultBranch,
    indexingStatus.data?.project?.activeBranch,
  ]);

  const startIndexing = api.project.startIndexing.useMutation({
    onSuccess: () => {
      toast.success("Indexing started — progress will update below");
      void indexingStatus.refetch();
    },
    onError: (err) => toast.error(err.message),
  });

  const cancelIndexing = api.project.cancelIndexing.useMutation({
    onSuccess: () => {
      toast.success("Indexing stopped. Credits for this run were refunded.");
      void indexingStatus.refetch();
    },
    onError: (err) => toast.error(err.message),
  });

  const updateActiveBranch = api.project.updateActiveBranch.useMutation({
    onSuccess: () => {
      void indexingStatus.refetch();
      void utils.project.getProjects.invalidate();
    },
    onError: (err) => toast.error(err.message),
  });

  const onBranchChange = (branch: string) => {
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

  if (!project) return null;

  const job = indexingStatus.data?.job;
  const jobRunning = job?.status === "QUEUED" || job?.status === "PROCESSING";
  const isIndexing = startIndexing.isPending || jobRunning;
  const indexed = formatDateAndTime(
    indexingStatus.data?.project?.lastIndexedAt,
  );
  const activeBranch =
    indexingStatus.data?.project?.activeBranch ??
    branches.data?.defaultBranch ??
    "Unknown";

  return (
    <div
      className={cn(
        "border-dust bg-lifted relative overflow-hidden rounded-2xl border p-5 shadow-[0_1px_2px_rgba(20,20,19,0.04),0_8px_24px_-16px_rgba(20,20,19,0.18)]",
        className,
      )}
    >
      <svg
        aria-hidden
        viewBox="0 0 400 200"
        preserveAspectRatio="none"
        className="text-ghost pointer-events-none absolute right-0 bottom-0 h-3/4 w-1/2"
      >
        <path
          d="M400 0 C330 60 300 110 220 130 C150 148 80 150 0 200 L400 200 Z"
          fill="currentColor"
          opacity="0.35"
        />
        <path
          d="M400 70 C340 110 300 150 230 165 C170 178 110 185 60 200 L400 200 Z"
          fill="currentColor"
          opacity="0.45"
        />
      </svg>

      <div className="relative flex flex-nowrap items-center gap-3">
        <span className="border-dust bg-ghost/60 text-ink flex size-10 shrink-0 items-center justify-center rounded-xl border">
          <Layers className="size-5" aria-hidden />
        </span>
        <p className="font-display text-ink shrink-0 text-xl font-semibold tracking-[-0.02em]">
          Indexing
        </p>
        <StatusBadge
          withIcon
          status={indexingStatus.data?.job?.status ?? "IDLE"}
          className="shrink-0 rounded-full px-2.5 py-1 text-sm"
        />
        <div className="ml-auto flex shrink-0 flex-nowrap items-center gap-2">
          <ThemeSelect
            icon={<GitBranch aria-hidden />}
            aria-label="Branch"
            value={selectedBranch}
            onChange={onBranchChange}
            disabled={
              membership.data?.role !== "OWNER" ||
              !branches.data?.branches?.length ||
              startIndexing.isPending ||
              updateActiveBranch.isPending
            }
            className="w-[9.5rem] shrink-0 flex-none [&>button]:h-11 [&>button]:rounded-xl [&>button]:bg-white/70 [&>button]:font-medium"
            placeholder={branches.isFetching ? "Loading…" : "No branches"}
            options={(branches.data?.branches ?? []).map((branchName) => ({
              value: branchName,
              label: branchName,
            }))}
          />
          <Button
            type="button"
            variant="outline"
            className="border-ink h-11 shrink-0 rounded-xl px-4 font-semibold whitespace-nowrap"
            disabled={
              !project?.id ||
              membership.data?.role !== "OWNER" ||
              !selectedBranch ||
              startIndexing.isPending
            }
            onClick={() => {
              if (!project?.id || !selectedBranch) return;
              startIndexing.mutate({
                projectId: project.id,
                branch: selectedBranch,
              });
            }}
          >
            <RefreshCw
              className={cn(
                "size-4",
                startIndexing.isPending && "animate-spin",
              )}
            />
            {startIndexing.isPending ? "Re-indexing…" : "Re-index repo"}
          </Button>
          {jobRunning ? (
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Stop indexing"
              title="Stop indexing"
              className="border-signal text-signal size-11 shrink-0 rounded-xl"
              disabled={
                membership.data?.role !== "OWNER" || cancelIndexing.isPending
              }
              onClick={() => {
                if (!project?.id) return;
                cancelIndexing.mutate({ projectId: project.id });
              }}
            >
              <Square
                className={cn(
                  "size-3.5 fill-current",
                  cancelIndexing.isPending && "animate-pulse",
                )}
              />
            </Button>
          ) : null}
        </div>
      </div>

      <div className="relative mt-5 flex items-stretch">
        {indexed ? (
          <time dateTime={indexed.iso} className="flex shrink-0 items-stretch">
            <span className="pr-8">
              <span className="text-slate flex items-center gap-2 text-xs font-medium tracking-[0.06em] uppercase">
                <CalendarDays className="text-ink/80 size-4 shrink-0" aria-hidden />
                Date
              </span>
              <span className="text-ink mt-1 block text-base font-semibold tabular-nums">
                {indexed.dateLabel}
              </span>
            </span>
            <span className="border-dust border-l pl-8 pr-8">
              <span className="text-slate flex items-center gap-2 text-xs font-medium tracking-[0.06em] uppercase">
                <Clock className="text-ink/80 size-4 shrink-0" aria-hidden />
                Time
              </span>
              <span className="text-ink mt-1 block text-base font-semibold tabular-nums">
                {indexed.timeLabel}
              </span>
            </span>
          </time>
        ) : (
          <p className="text-slate flex shrink-0 items-center gap-3 pr-8 text-sm">
            <CalendarDays className="size-5 shrink-0" aria-hidden />
            Not indexed yet
          </p>
        )}
        <p className="text-slate border-dust flex min-w-0 flex-1 items-center gap-3 border-l pl-8 text-sm">
          <GitBranch className="text-ink/80 size-5 shrink-0" aria-hidden />
          <span>
            Branch {activeBranch}
            <span className="mx-2">·</span>
            Webhook pushes re-index this branch
          </span>
        </p>
      </div>

      {job ? (
        <div className="relative mt-2.5 space-y-3">
          {isIndexing ? (
            <p
              className="text-ink truncate text-sm font-medium"
              title={
                job.statusDetail ||
                (job.status === "QUEUED"
                  ? "Preparing index"
                  : "Indexing repository")
              }
            >
              {job.statusDetail ||
                (job.status === "QUEUED"
                  ? "Preparing index"
                  : "Indexing repository")}
            </p>
          ) : null}
          <div className="bg-ghost h-2.5 overflow-hidden rounded-full">
            <div
              className="bg-ink h-full transition-all"
              style={{
                width: `${
                  job.totalFiles
                    ? Math.max(
                        6,
                        Math.round((job.processedFiles / job.totalFiles) * 100),
                      )
                    : 0
                }%`,
              }}
            />
          </div>
          <div className="flex flex-nowrap items-center gap-3">
            <p className="text-slate flex min-w-0 flex-1 items-center gap-3 text-sm">
              <FileText className="text-ink/80 size-5 shrink-0" aria-hidden />
              <span className="truncate">
                {job.mode === "INCREMENTAL" ? "Incremental" : "Full"} ·{" "}
                {job.processedFiles}/{job.totalFiles || 0} files processed
                {job.failedFiles ? ` · ${job.failedFiles} failed` : ""}
                {job.mode === "INCREMENTAL"
                  ? ` · +${job.addedFiles ?? 0} ~${job.modifiedFiles ?? 0} −${job.removedFiles ?? 0}`
                  : ""}
                {job.branch ? ` · Branch ${job.branch}` : ""}
              </span>
            </p>
            {isIndexing ? (
              <ProcessingWaitHint
                active
                startedAt={jobRunning ? job.startedAt : null}
                upgradeAfterMs={12_000}
                label="Elapsed"
                className="ml-auto shrink-0 flex-nowrap"
              />
            ) : null}
          </div>
          {job.errorMessage ? (
            <p className="text-signal text-xs">
              {/closed the connection|prisma\.indexingJob\.updateMany/i.test(
                job.errorMessage,
              )
                ? "The database connection dropped during indexing. Start the index again."
                : job.errorMessage}
            </p>
          ) : null}
        </div>
      ) : isIndexing ? (
        <div className="relative mt-5">
          <ProcessingWaitHint
            active
            upgradeAfterMs={12_000}
            label="Starting index"
          />
        </div>
      ) : null}
    </div>
  );
}
