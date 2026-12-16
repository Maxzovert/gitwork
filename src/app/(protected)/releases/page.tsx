"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ExternalLink,
  FileDiff,
  GitCompareArrows,
  Sparkles,
  Tag,
} from "lucide-react";
import { toast } from "sonner";

import { EmptyState } from "@/components/empty-state";
import { GitworkLogo } from "@/components/gitwork-logo";
import { PageHeader } from "@/components/page-header";
import { TagCompareLoader } from "@/components/tag-compare-loader";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import useProjects from "@/hooks/use-projects";
import { api } from "@/trpc/react";
import { cn } from "@/lib/utils";

/** Bump the trailing number: `v1.2.3` → `v1.2.4`. */
function suggestNextTag(names: string[]) {
  const latest = names[0];
  const match = /^(.*?)(\d+)$/.exec(latest ?? "");
  if (!match) return null;
  return `${match[1]}${Number(match[2]) + 1}`;
}

function fileStatusLabel(status: string) {
  switch (status) {
    case "added":
      return "Added";
    case "removed":
      return "Removed";
    case "renamed":
      return "Renamed";
    case "changed":
    case "modified":
      return "Modified";
    default:
      return status;
  }
}

function fileStatusTone(status: string) {
  if (status === "added") return "bg-emerald-500/10 text-emerald-800";
  if (status === "removed") return "bg-rose-500/10 text-rose-800";
  if (status === "renamed") return "bg-sky-500/10 text-sky-800";
  return "bg-[#f3f0ee] text-[#696969]";
}

type ResultTab = "commits" | "files" | "prs";

export default function ReleasesPage() {
  const { project, projectId } = useProjects();
  const [baseTag, setBaseTag] = useState("");
  const [headTag, setHeadTag] = useState("");
  const [compareKey, setCompareKey] = useState<{
    base: string;
    head: string;
  } | null>(null);
  const [resultTab, setResultTab] = useState<ResultTab>("commits");
  const [notes, setNotes] = useState("");
  const [releaseName, setReleaseName] = useState("");
  const [releaseTag, setReleaseTag] = useState("");
  const [notesFromAi, setNotesFromAi] = useState(false);
  const utils = api.useUtils();
  const scrolledToResults = useRef(false);

  const tagsQuery = api.project.listGithubTags.useQuery(
    { projectId: projectId ?? "" },
    { enabled: Boolean(projectId), retry: false },
  );

  const defaultHead =
    project?.activeBranch ?? project?.defaultBranch ?? "HEAD";
  const target = headTag || defaultHead;

  const canCompare =
    Boolean(projectId) &&
    Boolean(baseTag) &&
    Boolean(headTag) &&
    baseTag !== headTag;

  const compareQuery = api.project.compareGithubTags.useQuery(
    {
      projectId: projectId ?? "",
      baseTag: compareKey?.base ?? "",
      headTag: compareKey?.head ?? "",
    },
    {
      enabled: Boolean(projectId && compareKey?.base && compareKey?.head),
      retry: false,
    },
  );

  const generateChangelog = api.project.generateChangelog.useMutation({
    onSuccess: (data) => {
      setNotes(data.notes);
      setReleaseName(data.title);
      setNotesFromAi(true);
      if (!releaseTag.trim() && headTag) setReleaseTag(headTag);
      toast.success("Comparison summarized");
      document.getElementById("release-draft")?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    },
    onError: (err) =>
      toast.error(err.message || "Failed to summarize comparison"),
  });

  const createTag = api.project.createGithubTag.useMutation({
    onSuccess: (data) => {
      toast.success(`Tag ${data.tag} created`, {
        action: {
          label: "Open",
          onClick: () => window.open(data.url, "_blank", "noopener,noreferrer"),
        },
      });
      void utils.project.listGithubTags.invalidate({
        projectId: projectId ?? "",
      });
    },
    onError: (err) => toast.error(err.message || "Failed to create tag"),
  });

  const createRelease = api.project.createDraftGithubRelease.useMutation({
    onSuccess: (data) => {
      toast.success(
        data.tagCreated
          ? `Draft release created with new tag ${data.tagName}`
          : "Draft release created",
        {
          action: {
            label: "Open",
            onClick: () =>
              window.open(data.url, "_blank", "noopener,noreferrer"),
          },
        },
      );
      if (data.tagCreated) {
        void utils.project.listGithubTags.invalidate({
          projectId: projectId ?? "",
        });
      }
    },
    onError: (err) =>
      toast.error(err.message || "Failed to create draft release"),
  });

  const tags = useMemo(() => tagsQuery.data ?? [], [tagsQuery.data]);
  const trimmedTag = releaseTag.trim();
  const tagExists = tags.some((tag) => tag.name === trimmedTag);
  const suggestedTag = suggestNextTag(tags.map((tag) => tag.name));
  const compare = compareQuery.data;
  const compareUrl =
    compare?.compareUrl ?? generateChangelog.data?.compareUrl ?? null;
  const showCompareLoader = compareQuery.isFetching && !compare;

  useEffect(() => {
    if (!compare || showCompareLoader || scrolledToResults.current) return;
    scrolledToResults.current = true;
    document.getElementById("release-results")?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }, [compare, showCompareLoader]);

  function resetCompare() {
    setCompareKey(null);
    setResultTab("commits");
    scrolledToResults.current = false;
  }

  function runSummarize() {
    if (!projectId || !baseTag || !headTag) return;
    generateChangelog.mutate({
      projectId,
      baseTag,
      headTag,
    });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Releases"
        description="Compare tags, create tags, summarize changes, and draft a GitHub release."
      />

      {!projectId ? (
        <EmptyState
          icon={Tag}
          title="Select a project"
          description="Choose a project from Projects to work with releases."
        />
      ) : tagsQuery.isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-40 w-full rounded-2xl" />
          <Skeleton className="h-40 w-full rounded-2xl" />
        </div>
      ) : tagsQuery.isError ? (
        <EmptyState
          icon={Tag}
          title="Could not load tags"
          description={tagsQuery.error.message}
        />
      ) : (
        <>
          {/* Feature: Compare */}
          <section
            id="release-compare"
            className="overflow-hidden rounded-2xl border border-[#d1cdc7] bg-white"
          >
            <div className="flex items-start gap-3 border-b border-[#e6e2dc] px-5 py-4">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#f3f0ee] text-[#141413]">
                <FileDiff className="size-4" />
              </span>
              <div className="min-w-0">
                <h3 className="font-display text-lg tracking-[-0.02em] text-[#141413]">
                  Compare tags
                </h3>
                <p className="mt-0.5 text-sm text-[#696969]">
                  Select two tags to see commits, files, and stats between them.
                </p>
              </div>
            </div>

            <div className="space-y-4 px-5 py-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="space-y-1.5 text-sm">
                  <span className="font-medium text-[#141413]">Base tag</span>
                  <select
                    className="w-full rounded-xl border border-[#d1cdc7] bg-[#fcfbfa] px-3 py-2.5 text-sm text-[#141413] outline-none focus:border-[#141413]"
                    value={baseTag}
                    onChange={(e) => {
                      setBaseTag(e.target.value);
                      resetCompare();
                    }}
                  >
                    <option value="">Select base…</option>
                    {tags.map((tag) => (
                      <option key={tag.name} value={tag.name}>
                        {tag.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1.5 text-sm">
                  <span className="font-medium text-[#141413]">Head tag</span>
                  <select
                    className="w-full rounded-xl border border-[#d1cdc7] bg-[#fcfbfa] px-3 py-2.5 text-sm text-[#141413] outline-none focus:border-[#141413]"
                    value={headTag}
                    onChange={(e) => {
                      setHeadTag(e.target.value);
                      resetCompare();
                    }}
                  >
                    <option value="">Select head…</option>
                    {tags
                      .filter((tag) => tag.name !== baseTag)
                      .map((tag) => (
                        <option key={tag.name} value={tag.name}>
                          {tag.name}
                        </option>
                      ))}
                  </select>
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  className="h-10 rounded-xl"
                  disabled={!canCompare || compareQuery.isFetching}
                  onClick={() => {
                    if (!canCompare) return;
                    scrolledToResults.current = false;
                    setCompareKey({ base: baseTag, head: headTag });
                  }}
                >
                  <GitCompareArrows className="size-4" />
                  {compareQuery.isFetching ? "Comparing…" : "Compare"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="h-10 rounded-xl"
                  disabled={
                    !canCompare || generateChangelog.isPending
                  }
                  onClick={runSummarize}
                >
                  <Sparkles className="size-4" />
                  {generateChangelog.isPending
                    ? "Summarizing…"
                    : "Summarize comparison"}
                </Button>
                {baseTag && headTag && baseTag !== headTag ? (
                  <p className="font-mono text-xs text-[#696969]">
                    {baseTag} → {headTag}
                  </p>
                ) : null}
              </div>

              {!tags.length ? (
                <p className="text-sm text-[#696969]">
                  No tags found yet. Create one in the Create tag section below.
                </p>
              ) : tags.length < 2 ? (
                <p className="text-sm text-[#696969]">
                  Need at least two tags to compare.
                </p>
              ) : null}

              {compareQuery.isError ? (
                <p className="rounded-xl bg-[#fdecea] px-3 py-2 text-sm text-[#8a1f11]">
                  {compareQuery.error.message}
                </p>
              ) : null}
            </div>
          </section>

          {/* Feature: Results (after compare) */}
          {showCompareLoader ? (
            <TagCompareLoader
              base={compareKey?.base}
              head={compareKey?.head}
            />
          ) : null}

          {compare ? (
            <section
              id="release-results"
              className="overflow-hidden rounded-2xl border border-[#d1cdc7] bg-white"
            >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#e6e2dc] px-5 py-4">
                <div>
                  <h3 className="font-display text-lg tracking-[-0.02em] text-[#141413]">
                    Comparison results
                  </h3>
                  <p className="mt-1 font-mono text-sm text-[#696969]">
                    {compare.base}
                    <span className="mx-2 text-[#cf4500]">→</span>
                    {compare.head}
                    <span className="ml-2 rounded-full bg-[#f3f0ee] px-2 py-0.5 text-xs font-medium text-[#141413]">
                      {compare.status}
                    </span>
                  </p>
                </div>
                {compare.compareUrl ? (
                  <a
                    href={compare.compareUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#d1cdc7] bg-white px-3 text-sm text-[#141413] transition hover:bg-[#f3f0ee]"
                  >
                    View on GitHub
                    <ExternalLink className="size-3.5" />
                  </a>
                ) : null}
              </div>

              <div className="space-y-5 px-5 py-5">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <StatChip
                    label="Commits"
                    value={String(compare.totalCommits)}
                  />
                  <StatChip
                    label="Files"
                    value={String(compare.filesChanged)}
                  />
                  <StatChip
                    label="Additions"
                    value={`+${compare.additions}`}
                    tone="add"
                  />
                  <StatChip
                    label="Deletions"
                    value={`−${compare.deletions}`}
                    tone="del"
                  />
                </div>

                {compare.truncated ? (
                  <p className="text-sm text-[#696969]">
                    Large comparison — the file list may be truncated. Open
                    GitHub for the full diff.
                  </p>
                ) : null}

                <div>
                  <div className="flex flex-wrap gap-1 rounded-xl bg-[#f3f0ee] p-1">
                    {(
                      [
                        ["commits", `Commits (${compare.commits.length})`],
                        ["files", `Files (${compare.files.length})`],
                        ["prs", `PRs (${compare.pulls.length})`],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setResultTab(id)}
                        className={cn(
                          "rounded-lg px-3 py-1.5 text-xs font-medium transition",
                          resultTab === id
                            ? "bg-white text-[#141413] shadow-sm"
                            : "text-[#696969] hover:text-[#141413]",
                        )}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <div className="mt-3">
                    {resultTab === "commits" ? (
                      compare.commits.length ? (
                        <ul className="max-h-80 space-y-2 overflow-y-auto">
                          {compare.commits.map((commit) => (
                            <li
                              key={commit.sha}
                              className="rounded-xl border border-[#e6e2dc] bg-[#fcfbfa] px-3 py-2.5"
                            >
                              <p className="text-sm text-[#141413]">
                                {commit.message}
                              </p>
                              <p className="mt-1 font-mono text-xs text-[#696969]">
                                {commit.sha} · {commit.author}
                              </p>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-sm text-[#696969]">
                          No commits between these tags.
                        </p>
                      )
                    ) : null}

                    {resultTab === "files" ? (
                      compare.files.length ? (
                        <ul className="max-h-80 space-y-1.5 overflow-y-auto">
                          {compare.files.map((file) => (
                            <li
                              key={file.filename}
                              className="flex items-start justify-between gap-2 rounded-xl border border-[#e6e2dc] bg-[#fcfbfa] px-3 py-2.5"
                            >
                              <div className="min-w-0">
                                <p className="truncate font-mono text-xs text-[#141413]">
                                  {file.filename}
                                </p>
                                <span
                                  className={cn(
                                    "mt-1 inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium",
                                    fileStatusTone(file.status),
                                  )}
                                >
                                  {fileStatusLabel(file.status)}
                                </span>
                              </div>
                              <p className="shrink-0 font-mono text-[11px]">
                                <span className="text-emerald-700">
                                  +{file.additions}
                                </span>{" "}
                                <span className="text-rose-700">
                                  −{file.deletions}
                                </span>
                              </p>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-sm text-[#696969]">
                          No file changes reported.
                        </p>
                      )
                    ) : null}

                    {resultTab === "prs" ? (
                      compare.pulls.length ? (
                        <ul className="max-h-80 space-y-2 overflow-y-auto">
                          {compare.pulls.map((pull) => (
                            <li key={pull.number}>
                              <a
                                href={pull.url}
                                target="_blank"
                                rel="noreferrer"
                                className="flex items-center justify-between gap-3 rounded-xl border border-[#e6e2dc] bg-[#fcfbfa] px-3 py-2.5 transition hover:border-[#d1cdc7] hover:bg-white"
                              >
                                <div className="min-w-0">
                                  <p className="truncate text-sm text-[#141413]">
                                    {pull.title}
                                  </p>
                                  <p className="mt-0.5 font-mono text-xs text-[#696969]">
                                    #{pull.number}
                                  </p>
                                </div>
                                <ExternalLink className="size-3.5 shrink-0 text-[#696969]" />
                              </a>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-sm text-[#696969]">
                          No linked pull requests detected in commit messages.
                        </p>
                      )
                    ) : null}
                  </div>
                </div>
              </div>
            </section>
          ) : null}

          {/* Feature: Create tag */}
          <section
            id="release-create-tag"
            className="overflow-hidden rounded-2xl border border-[#d1cdc7] bg-white"
          >
            <div className="flex items-start gap-3 border-b border-[#e6e2dc] px-5 py-4">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#f3f0ee] text-[#141413]">
                <Tag className="size-4" />
              </span>
              <div className="min-w-0">
                <h3 className="font-display text-lg tracking-[-0.02em] text-[#141413]">
                  Create tag
                </h3>
                <p className="mt-0.5 text-sm text-[#696969]">
                  New tags point at{" "}
                  <span className="font-medium text-[#141413]">{target}</span>
                  {headTag ? " (selected head tag)" : ` (${defaultHead})`}.
                </p>
              </div>
            </div>

            <div className="space-y-4 px-5 py-4">
              {tags.length ? (
                <div>
                  <p className="text-[11px] font-semibold tracking-[0.08em] text-[#696969] uppercase">
                    On GitHub
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {tags.map((tag) => {
                      const selected = tag.name === trimmedTag;
                      return (
                        <button
                          key={tag.name}
                          type="button"
                          onClick={() => setReleaseTag(tag.name)}
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-xs transition-colors",
                            selected
                              ? "bg-[#141413] text-[#f3f0ee]"
                              : "bg-[#f3f0ee] text-[#141413] hover:bg-[#eceae6]",
                          )}
                        >
                          {selected ? <Check className="size-3" /> : null}
                          {tag.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <p className="text-sm text-[#696969]">
                  No tags on this repository yet.
                </p>
              )}

              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <label className="relative min-w-0 flex-1">
                  <span className="sr-only">Tag name</span>
                  <Tag className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#696969]" />
                  <input
                    className="h-10 w-full rounded-xl border border-[#d1cdc7] bg-[#fcfbfa] pr-3 pl-9 font-mono text-sm text-[#141413] outline-none focus:border-[#141413]"
                    placeholder={suggestedTag ?? "v1.2.0"}
                    value={releaseTag}
                    onChange={(e) => setReleaseTag(e.target.value)}
                  />
                </label>
                <Button
                  type="button"
                  className="h-10 shrink-0 rounded-xl"
                  disabled={!trimmedTag || tagExists || createTag.isPending}
                  onClick={() => {
                    if (!projectId || !trimmedTag) return;
                    createTag.mutate({
                      projectId,
                      tag: trimmedTag,
                      target,
                    });
                  }}
                >
                  {createTag.isPending ? "Creating…" : "Create tag"}
                </Button>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs text-[#696969]">
                {trimmedTag && tagExists ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 font-medium text-emerald-800">
                    <Check className="size-3" />
                    Already on GitHub
                  </span>
                ) : trimmedTag ? (
                  <span>Will be created at {target}</span>
                ) : (
                  <span>Pick an existing tag or type a new name.</span>
                )}
                {suggestedTag && suggestedTag !== trimmedTag ? (
                  <button
                    type="button"
                    className="rounded-full bg-[#f3f0ee] px-2 py-0.5 font-mono text-[#141413] hover:bg-[#eceae6]"
                    onClick={() => setReleaseTag(suggestedTag)}
                  >
                    Use {suggestedTag}
                  </button>
                ) : null}
              </div>
            </div>
          </section>

          {/* Feature: Draft release */}
          <section
            id="release-draft"
            className="space-y-4 overflow-hidden rounded-2xl border border-[#d1cdc7] bg-white p-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#f3f0ee] text-[#141413]">
                  <Sparkles className="size-4" />
                </span>
                <div>
                  <h3 className="font-display text-lg tracking-[-0.02em] text-[#141413]">
                    Draft release
                  </h3>
                  <p className="mt-0.5 text-sm text-[#696969]">
                    Write or AI-summarize notes, then create a draft on GitHub.
                  </p>
                </div>
              </div>
              {compareUrl ? (
                <a
                  href={compareUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-sm text-[#696969] hover:text-[#141413]"
                >
                  View compare on GitHub
                  <ExternalLink className="size-3.5" />
                </a>
              ) : null}
            </div>

            {generateChangelog.isPending ? (
              <div className="flex items-center gap-3 rounded-xl border border-[#e6e2dc] bg-[#fcfbfa] px-4 py-3">
                <span className="relative flex size-10 items-center justify-center">
                  <span className="absolute inset-0 animate-ping rounded-[10px] bg-[#141413]/10 [animation-duration:1.6s]" />
                  <GitworkLogo size={32} />
                </span>
                <div>
                  <p className="text-sm font-medium text-[#141413]">
                    Writing release notes…
                  </p>
                  <p className="text-xs text-[#696969]">
                    AI is summarizing the selected tag range.
                  </p>
                </div>
              </div>
            ) : null}

            {notesFromAi && notes.trim() && !generateChangelog.isPending ? (
              <p className="rounded-xl bg-[#f3f0ee] px-3 py-2 text-xs text-[#696969]">
                AI filled these notes — edit freely before publishing.
              </p>
            ) : null}

            <label className="block space-y-1.5 text-sm">
              <span className="font-medium text-[#141413]">Release title</span>
              <input
                className="w-full rounded-xl border border-[#d1cdc7] bg-[#fcfbfa] px-3 py-2.5 text-sm text-[#141413] outline-none focus:border-[#141413]"
                value={releaseName}
                onChange={(e) => {
                  setReleaseName(e.target.value);
                  setNotesFromAi(false);
                }}
                placeholder="Short release title"
                disabled={generateChangelog.isPending}
              />
            </label>

            <label className="block space-y-1.5 text-sm">
              <span className="font-medium text-[#141413]">
                Description (markdown)
              </span>
              <textarea
                value={notes}
                onChange={(e) => {
                  setNotes(e.target.value);
                  setNotesFromAi(false);
                }}
                rows={14}
                placeholder={"## Highlights\n…"}
                disabled={generateChangelog.isPending}
                className="w-full rounded-xl border border-[#d1cdc7] bg-[#fcfbfa] px-3 py-3 font-mono text-sm leading-6 text-[#141413] outline-none focus:border-[#141413] disabled:opacity-60"
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#e6e2dc] pt-4">
              <p className="text-sm text-[#696969]">
                Tag:{" "}
                <span className="font-mono font-medium text-[#141413]">
                  {trimmedTag || "none yet"}
                </span>
                {trimmedTag
                  ? tagExists
                    ? " · already on GitHub"
                    : " · created with the draft"
                  : null}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="h-10 rounded-xl"
                  disabled={
                    !canCompare || generateChangelog.isPending
                  }
                  onClick={runSummarize}
                >
                  <Sparkles className="size-4" />
                  {generateChangelog.isPending
                    ? "Summarizing…"
                    : "Summarize"}
                </Button>
                <Button
                  type="button"
                  className="h-10 rounded-xl"
                  disabled={
                    !notes.trim() ||
                    !releaseName.trim() ||
                    !releaseTag.trim() ||
                    createRelease.isPending ||
                    generateChangelog.isPending
                  }
                  onClick={() => {
                    if (!projectId) return;
                    createRelease.mutate({
                      projectId,
                      tag: releaseTag.trim(),
                      name: releaseName.trim(),
                      body: notes,
                      target,
                    });
                  }}
                >
                  {createRelease.isPending
                    ? "Creating draft…"
                    : "Create draft on GitHub"}
                </Button>
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

function StatChip({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "add" | "del";
}) {
  return (
    <div className="rounded-xl border border-[#e6e2dc] bg-[#fcfbfa] px-3 py-3">
      <p className="text-[11px] font-semibold tracking-[0.08em] text-[#696969] uppercase">
        {label}
      </p>
      <p
        className={cn(
          "mt-1 font-mono text-lg tracking-tight",
          tone === "add" && "text-emerald-700",
          tone === "del" && "text-rose-700",
          !tone && "text-[#141413]",
        )}
      >
        {value}
      </p>
    </div>
  );
}
