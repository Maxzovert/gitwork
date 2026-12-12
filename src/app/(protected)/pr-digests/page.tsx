"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ExternalLink,
  FileText,
  GitMerge,
  GitPullRequestArrow,
  Github,
  MessageSquarePlus,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";
import { PlanFeatureGate } from "@/components/plan-feature-gate";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import useProjects from "@/hooks/use-projects";
import { usePlanEntitlements } from "@/hooks/use-plan-entitlements";
import { api } from "@/trpc/react";
import { requiredPlanForFeature } from "@/lib/plans";
import { cn } from "@/lib/utils";
import { githubBlobUrl, parseGithubUrl } from "@/lib/github-url";

type DigestPr = {
  number: number;
  title: string;
  author: string;
  url: string;
  headSha: string;
  isDraft: boolean;
  state: "open";
  createdAt: string;
  updatedAt: string;
  additions: number;
  deletions: number;
  changedFiles: number;
  summary: string;
  reviewerFocus: string[];
  riskLevel: "low" | "medium" | "high";
  riskAreas: string[];
  filenames: string[];
};

function RiskBadge({ level }: { level: "low" | "medium" | "high" }) {
  const styles =
    level === "high"
      ? "bg-[#fdecea] text-[#b42318] ring-[#f5c2c0]"
      : level === "medium"
        ? "bg-amber-500/10 text-amber-800 ring-amber-500/20"
        : "bg-emerald-500/10 text-emerald-800 ring-emerald-500/20";

  return (
    <span
      className={cn(
        "inline-flex rounded-md px-2.5 py-1 text-xs font-semibold capitalize ring-1 ring-inset",
        styles,
      )}
    >
      {level} risk
    </span>
  );
}

function StatCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: number;
  hint: string;
}) {
  return (
    <div className="rounded-xl border border-[#d1cdc7] bg-white p-4 sm:p-5">
      <p className="text-[11px] font-semibold tracking-[0.08em] text-[#696969] uppercase">
        {label}
      </p>
      <p className="font-display mt-2 text-3xl tracking-[-0.02em] text-[#141413]">
        {value}
      </p>
      <p className="mt-1 text-sm text-[#696969]">{hint}</p>
    </div>
  );
}

export default function PullRequestDigestsPage() {
  const { project, projectId } = useProjects();
  const { entitlements, allows, isFetched } = usePlanEntitlements();
  const digestsAllowed = allows(entitlements.prDigest);
  const utils = api.useUtils();

  const [selectedPrNumber, setSelectedPrNumber] = useState<number | null>(null);
  const [commentOpen, setCommentOpen] = useState(false);
  const [commentBody, setCommentBody] = useState("");
  const [mergeConfirmOpen, setMergeConfirmOpen] = useState(false);

  const digestMutation = api.project.getPullRequestDigest.useMutation({
    onSuccess: () => {
      void utils.settings.getCredits.invalidate();
      setSelectedPrNumber(null);
    },
    onError: (err) => toast.error(err.message || "Failed to generate digest"),
  });

  const postDigest = api.project.postPullRequestDigestComment.useMutation({
    onSuccess: (data, variables) => {
      toast.success(`Posted digest review on #${variables.prNumber}`, {
        action: {
          label: "Open PR",
          onClick: () =>
            window.open(data.prUrl, "_blank", "noopener,noreferrer"),
        },
      });
    },
    onError: (err) => toast.error(err.message || "Failed to post digest"),
  });

  const postComment = api.project.postPullRequestComment.useMutation({
    onSuccess: (data, variables) => {
      toast.success(`Commented on #${variables.prNumber}`, {
        action: {
          label: "Open PR",
          onClick: () =>
            window.open(data.prUrl, "_blank", "noopener,noreferrer"),
        },
      });
      setCommentOpen(false);
      setCommentBody("");
    },
    onError: (err) => toast.error(err.message || "Failed to post comment"),
  });

  const approvePr = api.project.approvePullRequest.useMutation({
    onSuccess: (data, variables) => {
      toast.success(`Approved #${variables.prNumber}`, {
        action: {
          label: "Open PR",
          onClick: () =>
            window.open(data.prUrl, "_blank", "noopener,noreferrer"),
        },
      });
      void utils.project.getPullRequestCapabilities.invalidate({
        projectId: variables.projectId,
        prNumber: variables.prNumber,
      });
    },
    onError: (err) => toast.error(err.message || "Failed to approve"),
  });

  const mergePr = api.project.mergePullRequest.useMutation({
    onSuccess: (data, variables) => {
      setMergeConfirmOpen(false);
      toast.success(data.message || `Merged #${variables.prNumber}`, {
        action: {
          label: "Open PR",
          onClick: () =>
            window.open(data.prUrl, "_blank", "noopener,noreferrer"),
        },
      });
      void utils.project.getPullRequestCapabilities.invalidate({
        projectId: variables.projectId,
        prNumber: variables.prNumber,
      });
      // Refresh digest so the PR leaves the open list.
      if (projectId) digestMutation.mutate({ projectId });
    },
    onError: (err) => toast.error(err.message || "Failed to merge"),
  });

  const capabilities = api.project.getPullRequestCapabilities.useQuery(
    {
      projectId: projectId!,
      prNumber: selectedPrNumber!,
    },
    {
      enabled: Boolean(projectId && selectedPrNumber && digestsAllowed),
      retry: false,
    },
  );

  const generateDigest = () => {
    if (!projectId || !digestsAllowed) return;
    digestMutation.mutate({ projectId });
  };

  const digestData = digestMutation.data;
  const isFetching = digestMutation.isPending;
  const isError = digestMutation.isError;
  const errorMessage = digestMutation.error?.message;
  const hasRequested = digestMutation.isSuccess || isFetching || isError;

  const selectedPr = useMemo(
    () =>
      digestData?.openPullRequests.find((pr) => pr.number === selectedPrNumber) ??
      null,
    [digestData, selectedPrNumber],
  );

  useEffect(() => {
    if (!digestData || selectedPrNumber == null) return;
    const stillOpen = digestData.openPullRequests.some(
      (pr) => pr.number === selectedPrNumber,
    );
    if (!stillOpen) setSelectedPrNumber(null);
  }, [digestData, selectedPrNumber]);

  const branch = project?.activeBranch ?? project?.defaultBranch ?? "HEAD";
  let repoCleaned: string | null = null;
  try {
    if (project?.githubUrl) {
      repoCleaned = parseGithubUrl(project.githubUrl).cleaned;
    }
  } catch {
    repoCleaned = null;
  }

  const actionBusy =
    postDigest.isPending ||
    postComment.isPending ||
    approvePr.isPending ||
    mergePr.isPending;

  return (
    <div className="space-y-6">
      <PageHeader
        title="PR Digests"
        description="AI summary of open pull requests, risk areas, and what changed in the last 7 days."
        actions={
          digestsAllowed ? (
            <Button
              type="button"
              onClick={generateDigest}
              disabled={!projectId || isFetching}
              className="gap-2"
            >
              <RefreshCw
                className={cn("size-4", isFetching && "animate-spin")}
              />
              {hasRequested && digestData ? "Refresh digest" : "Generate digest"}
            </Button>
          ) : null
        }
      />

      {isFetched && !digestsAllowed ? (
        <PlanFeatureGate
          icon={GitPullRequestArrow}
          title="PR digests need Pro"
          description="Generate risk-aware summaries of open pull requests and post review comments. Upgrade to unlock digests."
          requiredPlan={requiredPlanForFeature("prDigest")}
        />
      ) : !projectId ? (
        <EmptyState
          icon={GitPullRequestArrow}
          title="Select a project"
          description="Choose a project from Projects to generate a PR digest."
        />
      ) : !hasRequested ? (
        <EmptyState
          icon={GitPullRequestArrow}
          title="Generate a PR digest"
          description="Pull live open PRs from GitHub, review risk, then approve, comment, or merge from here."
          action={
            <Button type="button" onClick={generateDigest}>
              Generate digest
            </Button>
          }
        />
      ) : isFetching ? (
        <div className="space-y-4">
          <Skeleton className="h-32 w-full rounded-2xl" />
          <div className="grid gap-4 sm:grid-cols-3">
            <Skeleton className="h-28 rounded-2xl" />
            <Skeleton className="h-28 rounded-2xl" />
            <Skeleton className="h-28 rounded-2xl" />
          </div>
          <Skeleton className="h-64 w-full rounded-2xl" />
        </div>
      ) : isError ? (
        <EmptyState
          icon={AlertTriangle}
          title="Could not generate digest"
          description={errorMessage}
          action={
            <Button type="button" variant="outline" onClick={generateDigest}>
              Try again
            </Button>
          }
        />
      ) : digestData ? (
        <>
          <section className="space-y-4">
            <div className="rounded-xl border border-[#d1cdc7] bg-white p-5">
              <div className="flex items-center gap-2">
                <FileText className="size-4 text-[#cf4500]" />
                <h3 className="font-display text-lg tracking-[-0.02em] text-[#141413]">
                  Executive summary
                </h3>
              </div>
              <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-[#141413]">
                {digestData.executiveSummary}
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <StatCard
                label="Opened"
                value={digestData.changedSinceLastWeek.opened}
                hint="PRs opened in the last 7 days"
              />
              <StatCard
                label="Merged"
                value={digestData.changedSinceLastWeek.merged}
                hint="PRs merged in the last 7 days"
              />
              <StatCard
                label="Active"
                value={digestData.changedSinceLastWeek.active}
                hint="PRs updated in the last 7 days"
              />
            </div>
          </section>

          <section className="grid gap-4 lg:grid-cols-[1.15fr_0.85fr]">
            <div className="rounded-xl border border-[#d1cdc7] bg-white p-5">
              <PrList
                prs={digestData.openPullRequests}
                onSelect={setSelectedPrNumber}
              />
            </div>

            <div className="space-y-4">
              <section className="rounded-xl border border-[#d1cdc7] bg-white p-5">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="size-4 text-[#cf4500]" />
                  <h3 className="font-display text-lg tracking-[-0.02em] text-[#141413]">
                    Risk highlights
                  </h3>
                </div>
                {digestData.riskHighlights.length ? (
                  <div className="mt-4 space-y-3">
                    {digestData.riskHighlights.map((item) => (
                      <button
                        key={item.prNumber}
                        type="button"
                        onClick={() => setSelectedPrNumber(item.prNumber)}
                        className="w-full rounded-xl border border-[#d1cdc7] bg-[#fcfbfa] p-4 text-left transition hover:border-[#141413]/20 hover:bg-white"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <p className="min-w-0 truncate text-sm font-medium text-[#141413]">
                            #{item.prNumber} {item.title}
                          </p>
                          <RiskBadge level={item.riskLevel} />
                        </div>
                        <ul className="mt-3 space-y-1.5 text-sm text-[#696969]">
                          {item.reasons.map((reason) => (
                            <li key={reason} className="flex gap-2">
                              <span className="text-[#cf4500]">•</span>
                              <span>{reason}</span>
                            </li>
                          ))}
                        </ul>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="mt-4 text-sm text-[#696969]">
                    No major risk flags detected across current open PRs.
                  </p>
                )}
              </section>

              <section className="rounded-xl border border-[#d1cdc7] bg-white p-5">
                <div className="flex items-center gap-2">
                  <BarChart3 className="size-4 text-[#cf4500]" />
                  <h3 className="font-display text-lg tracking-[-0.02em] text-[#141413]">
                    Changed since last week
                  </h3>
                </div>
                {digestData.changedSinceLastWeek.themes.length ? (
                  <ul className="mt-4 space-y-2 text-sm text-[#141413]">
                    {digestData.changedSinceLastWeek.themes.map((theme) => (
                      <li key={theme} className="flex gap-2">
                        <span className="text-[#cf4500]">•</span>
                        <span>{theme}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-4 text-sm text-[#696969]">
                    No dominant themes were detected from recent PR activity.
                  </p>
                )}
              </section>
            </div>
          </section>

          <Dialog
            open={selectedPr != null}
            onOpenChange={(open) => {
              if (!open) {
                setSelectedPrNumber(null);
                setCommentOpen(false);
                setCommentBody("");
                setMergeConfirmOpen(false);
              }
            }}
          >
            <DialogContent className="max-h-[90vh] overflow-y-auto border-[#d1cdc7] bg-white sm:max-w-2xl">
              {selectedPr ? (
                <PrDetail
                  pr={selectedPr}
                  branch={branch}
                  repoCleaned={repoCleaned}
                  actionBusy={actionBusy}
                  capabilities={capabilities.data}
                  capabilitiesLoading={capabilities.isLoading}
                  capabilitiesError={capabilities.error?.message}
                  onPostDigest={() => {
                    if (!projectId) return;
                    postDigest.mutate({
                      projectId,
                      prNumber: selectedPr.number,
                      title: selectedPr.title,
                      summary: selectedPr.summary,
                      riskLevel: selectedPr.riskLevel,
                      riskAreas: selectedPr.riskAreas,
                      reviewerFocus: selectedPr.reviewerFocus,
                    });
                  }}
                  postingDigest={postDigest.isPending}
                  onOpenComment={() => {
                    setMergeConfirmOpen(false);
                    setCommentBody(
                      `## Notes from Gitwork\n\n${selectedPr.summary}\n`,
                    );
                    setCommentOpen(true);
                  }}
                  onApprove={() => {
                    if (!projectId) return;
                    approvePr.mutate({
                      projectId,
                      prNumber: selectedPr.number,
                    });
                  }}
                  approving={approvePr.isPending}
                  onRequestMerge={() => {
                    setCommentOpen(false);
                    setMergeConfirmOpen(true);
                  }}
                  mergeConfirmOpen={mergeConfirmOpen}
                  onMergeCancel={() => setMergeConfirmOpen(false)}
                  onMergeConfirm={() => {
                    if (!projectId || !selectedPr) return;
                    mergePr.mutate({
                      projectId,
                      prNumber: selectedPr.number,
                      mergeMethod: "squash",
                      commitTitle: `${selectedPr.title} (#${selectedPr.number})`,
                    });
                  }}
                  merging={mergePr.isPending}
                  commentOpen={commentOpen}
                  commentBody={commentBody}
                  onCommentBodyChange={setCommentBody}
                  onCommentCancel={() => {
                    setCommentOpen(false);
                    setCommentBody("");
                  }}
                  onCommentSubmit={() => {
                    if (!projectId || !selectedPr) return;
                    postComment.mutate({
                      projectId,
                      prNumber: selectedPr.number,
                      body: commentBody.trim(),
                    });
                  }}
                  commenting={postComment.isPending}
                />
              ) : null}
            </DialogContent>
          </Dialog>
        </>
      ) : null}
    </div>
  );
}

function PrList({
  prs,
  onSelect,
}: {
  prs: DigestPr[];
  onSelect: (prNumber: number) => void;
}) {
  return (
    <div>
      <div className="flex items-center gap-2">
        <GitPullRequestArrow className="size-4 text-[#cf4500]" />
        <h3 className="font-display text-lg tracking-[-0.02em] text-[#141413]">
          Open pull requests
        </h3>
      </div>
      <p className="mt-1 text-sm text-[#696969]">
        Select a PR to review the digest, comment, approve, or merge.
      </p>

      {prs.length ? (
        <div className="mt-4 space-y-3">
          {prs.map((pr) => (
            <button
              key={pr.number}
              type="button"
              onClick={() => onSelect(pr.number)}
              className="flex w-full items-start justify-between gap-3 rounded-xl border border-[#d1cdc7] bg-[#fcfbfa] p-4 text-left transition hover:border-[#141413]/20 hover:bg-white"
            >
              <div className="min-w-0">
                <p className="font-display text-base tracking-[-0.02em] text-[#141413]">
                  #{pr.number} {pr.title}
                </p>
                <p className="mt-1 text-sm text-[#696969]">
                  {pr.author} · {pr.changedFiles} files · +{pr.additions}/-
                  {pr.deletions}
                  {pr.isDraft ? " · Draft" : ""}
                </p>
                <p className="mt-2 line-clamp-2 text-sm leading-5 text-[#3d3a37]">
                  {pr.summary}
                </p>
              </div>
              <RiskBadge level={pr.riskLevel} />
            </button>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={GitPullRequestArrow}
          title="No open PRs"
          description="There are no open pull requests for this repository right now."
          className="mt-4"
        />
      )}
    </div>
  );
}

function PrDetail({
  pr,
  branch,
  repoCleaned,
  actionBusy,
  capabilities,
  capabilitiesLoading,
  capabilitiesError,
  onPostDigest,
  postingDigest,
  onOpenComment,
  onApprove,
  approving,
  onRequestMerge,
  mergeConfirmOpen,
  onMergeCancel,
  onMergeConfirm,
  merging,
  commentOpen,
  commentBody,
  onCommentBodyChange,
  onCommentCancel,
  onCommentSubmit,
  commenting,
}: {
  pr: DigestPr;
  branch: string;
  repoCleaned: string | null;
  actionBusy: boolean;
  capabilities:
    | {
        canApprove: boolean;
        canMerge: boolean;
        canComment: boolean;
        approveBlockedReason: string | null;
        mergeBlockedReason: string | null;
        merged: boolean;
      }
    | undefined;
  capabilitiesLoading: boolean;
  capabilitiesError?: string;
  onPostDigest: () => void;
  postingDigest: boolean;
  onOpenComment: () => void;
  onApprove: () => void;
  approving: boolean;
  onRequestMerge: () => void;
  mergeConfirmOpen: boolean;
  onMergeCancel: () => void;
  onMergeConfirm: () => void;
  merging: boolean;
  commentOpen: boolean;
  commentBody: string;
  onCommentBodyChange: (value: string) => void;
  onCommentCancel: () => void;
  onCommentSubmit: () => void;
  commenting: boolean;
}) {
  return (
    <div className="pr-6">
      <DialogHeader className="text-left">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <DialogTitle className="font-display text-xl tracking-[-0.02em] text-[#141413]">
              <Link
                href={pr.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 hover:underline"
              >
                #{pr.number} {pr.title}
                <ExternalLink className="size-4" />
              </Link>
            </DialogTitle>
            <DialogDescription className="mt-1 text-sm text-[#696969]">
              {pr.author} · {pr.changedFiles} files · +{pr.additions}/-
              {pr.deletions}
              {pr.isDraft ? " · Draft" : ""}
            </DialogDescription>
          </div>
          <RiskBadge level={pr.riskLevel} />
        </div>
      </DialogHeader>

      <div className="mt-4 flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="gap-1.5"
          disabled={actionBusy}
          onClick={onOpenComment}
        >
          <MessageSquarePlus className="size-3.5" />
          Comment on PR
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="gap-1.5"
          disabled={actionBusy || postingDigest}
          onClick={onPostDigest}
        >
          <Github className="size-3.5" />
          {postingDigest ? "Posting…" : "Post digest"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="gap-1.5"
          disabled={
            actionBusy ||
            capabilitiesLoading ||
            !capabilities?.canApprove ||
            approving
          }
          title={capabilities?.approveBlockedReason ?? undefined}
          onClick={onApprove}
        >
          <CheckCircle2 className="size-3.5" />
          {approving ? "Approving…" : "Approve"}
        </Button>
        <Button
          type="button"
          size="sm"
          className="gap-1.5"
          disabled={
            actionBusy ||
            capabilitiesLoading ||
            !capabilities?.canMerge ||
            merging
          }
          title={capabilities?.mergeBlockedReason ?? undefined}
          onClick={onRequestMerge}
        >
          <GitMerge className="size-3.5" />
          {merging ? "Merging…" : "Merge"}
        </Button>
      </div>

      {capabilitiesLoading ? (
        <p className="mt-3 text-xs text-[#696969]">
          Checking GitHub permissions…
        </p>
      ) : capabilitiesError ? (
        <p className="mt-3 text-xs text-[#b42318]">
          Could not load GitHub permissions. Connect GitHub or reconnect your
          account to approve/merge. ({capabilitiesError})
        </p>
      ) : capabilities?.merged ? (
        <p className="mt-3 text-xs text-emerald-700">
          This pull request is already merged.
        </p>
      ) : (
        <div className="mt-3 space-y-1 text-xs text-[#696969]">
          {!capabilities?.canApprove && capabilities?.approveBlockedReason ? (
            <p>Approve unavailable: {capabilities.approveBlockedReason}</p>
          ) : null}
          {!capabilities?.canMerge && capabilities?.mergeBlockedReason ? (
            <p>Merge unavailable: {capabilities.mergeBlockedReason}</p>
          ) : null}
        </div>
      )}

      {mergeConfirmOpen ? (
        <div className="mt-4 space-y-3 rounded-xl border border-[#d1cdc7] bg-[#fcfbfa] p-4">
          <div className="flex items-start gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#141413] text-white">
              <GitMerge className="size-4" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#141413]">
                Merge #{pr.number}?
              </p>
              <p className="mt-1 text-sm leading-relaxed text-[#696969]">
                Squash and merge{" "}
                <span className="font-medium text-[#141413]">
                  “{pr.title}”
                </span>
                . This cannot be undone from Gitwork.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={merging}
              onClick={onMergeCancel}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              className="gap-1.5"
              disabled={merging}
              onClick={onMergeConfirm}
            >
              <GitMerge className="size-3.5" />
              {merging ? "Merging…" : "Confirm merge"}
            </Button>
          </div>
        </div>
      ) : null}

      {commentOpen ? (
        <div className="mt-4 space-y-3 rounded-xl border border-[#d1cdc7] bg-[#fcfbfa] p-4">
          <p className="text-sm font-medium text-[#141413]">
            Comment on #{pr.number}
          </p>
          <p className="text-xs text-[#696969]">
            Posts a conversation comment on the GitHub pull request.
          </p>
          <Textarea
            value={commentBody}
            onChange={(e) => onCommentBodyChange(e.target.value)}
            rows={6}
            placeholder="Describe the issue or review note…"
            className="min-h-[120px] bg-white"
          />
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onCommentCancel}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!commentBody.trim() || commenting}
              onClick={onCommentSubmit}
            >
              {commenting ? "Posting…" : "Post comment"}
            </Button>
          </div>
        </div>
      ) : null}

      <p className="mt-5 whitespace-pre-wrap text-sm leading-6 text-[#3d3a37]">
        {pr.summary}
      </p>

      {pr.riskAreas.length ? (
        <div className="mt-5">
          <p className="text-[11px] font-semibold tracking-[0.1em] text-[#8a847c] uppercase">
            Risk areas
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {pr.riskAreas.map((risk) => (
              <span
                key={risk}
                className="rounded-full bg-[#eceae6] px-2.5 py-1 text-xs text-[#696969]"
              >
                {risk}
              </span>
            ))}
          </div>
        </div>
      ) : null}

      {pr.reviewerFocus.length ? (
        <div className="mt-5">
          <p className="text-[11px] font-semibold tracking-[0.1em] text-[#8a847c] uppercase">
            Reviewer focus
          </p>
          <ul className="mt-2 space-y-1.5 text-sm text-[#141413]">
            {pr.reviewerFocus.map((item) => (
              <li key={item} className="flex gap-2">
                <span className="text-[#cf4500]">•</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {pr.riskLevel !== "low" && pr.filenames.length && repoCleaned ? (
        <div className="mt-5">
          <p className="text-[11px] font-semibold tracking-[0.1em] text-[#8a847c] uppercase">
            Risk files
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {pr.filenames.slice(0, 8).map((filename) => (
              <a
                key={filename}
                href={githubBlobUrl(repoCleaned, branch, filename)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-md bg-[#eceae6] px-2 py-1 font-mono text-[11px] text-[#696969] hover:text-[#141413]"
              >
                {filename.split("/").pop()}
                <ExternalLink className="size-3" />
              </a>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
