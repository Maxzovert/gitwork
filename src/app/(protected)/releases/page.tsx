"use client";

import { useMemo, useState } from "react";
import { ExternalLink, Tag } from "lucide-react";
import { toast } from "sonner";

import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import useProjects from "@/hooks/use-projects";
import { api } from "@/trpc/react";

export default function ReleasesPage() {
  const { project, projectId } = useProjects();
  const [baseTag, setBaseTag] = useState("");
  const [headTag, setHeadTag] = useState("");
  const [notes, setNotes] = useState("");
  const [releaseName, setReleaseName] = useState("");
  const [releaseTag, setReleaseTag] = useState("");
  const utils = api.useUtils();

  const tagsQuery = api.project.listGithubTags.useQuery(
    { projectId: projectId ?? "" },
    { enabled: Boolean(projectId), retry: false },
  );

  const defaultHead =
    project?.activeBranch ?? project?.defaultBranch ?? "HEAD";
  /** Where a new tag points: the chosen head, or the active branch. */
  const target = headTag || defaultHead;

  const generateChangelog = api.project.generateChangelog.useMutation({
    onSuccess: (data) => {
      setNotes(data.notes);
      setReleaseName(data.title);
      toast.success("Title and notes generated");
    },
    onError: (err) =>
      toast.error(err.message || "Failed to generate release notes"),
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
  const tagExists = tags.some((tag) => tag.name === releaseTag.trim());

  return (
    <div className="space-y-6">
      <PageHeader
        title="Releases"
        description="Generate a title and notes from Git tags, create a tag, and draft a GitHub Release."
      />

      {!projectId ? (
        <EmptyState
          icon={Tag}
          title="Select a project"
          description="Choose a project from Projects to draft release notes."
        />
      ) : tagsQuery.isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-10 w-full rounded-xl" />
          <Skeleton className="h-40 w-full rounded-xl" />
        </div>
      ) : tagsQuery.isError ? (
        <EmptyState
          icon={Tag}
          title="Could not load tags"
          description={tagsQuery.error.message}
        />
      ) : (
        <>
          <section className="rounded-xl border border-[#d1cdc7] bg-white p-5">
            <h3 className="font-display text-lg tracking-[-0.02em] text-[#141413]">
              Compare range
            </h3>
            <p className="mt-1 text-sm text-[#696969]">
              Pick a base tag and a head (tag or active branch). Pushes to the
              active branch also re-index the codebase automatically.
            </p>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className="space-y-1.5 text-sm">
                <span className="font-medium text-[#141413]">Base tag</span>
                <select
                  className="border-border bg-background w-full rounded-lg border px-3 py-2"
                  value={baseTag}
                  onChange={(e) => setBaseTag(e.target.value)}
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
                <span className="font-medium text-[#141413]">Head</span>
                <select
                  className="border-border bg-background w-full rounded-lg border px-3 py-2"
                  value={headTag}
                  onChange={(e) => setHeadTag(e.target.value)}
                >
                  <option value="">{defaultHead} (active branch)</option>
                  {tags
                    .filter((tag) => tag.name !== defaultHead)
                    .map((tag) => (
                      <option key={tag.name} value={tag.name}>
                        {tag.name}
                      </option>
                    ))}
                </select>
              </label>
            </div>

            <div className="mt-4">
              <Button
                type="button"
                disabled={!baseTag || generateChangelog.isPending}
                onClick={() => {
                  if (!projectId || !baseTag) return;
                  generateChangelog.mutate({
                    projectId,
                    baseTag,
                    headTag: headTag || undefined,
                  });
                }}
              >
                {generateChangelog.isPending
                  ? "Generating…"
                  : "Generate title & notes"}
              </Button>
            </div>

            {!tags.length ? (
              <p className="mt-4 text-sm text-[#696969]">
                No tags found on this repository yet. Create one below.
              </p>
            ) : null}
          </section>

          <section className="space-y-4 rounded-xl border border-[#d1cdc7] bg-white p-5">
            <div>
              <h3 className="font-display text-lg tracking-[-0.02em] text-[#141413]">
                Tag
              </h3>
              <p className="mt-1 text-sm text-[#696969]">
                Creates the tag on GitHub at{" "}
                <span className="font-medium text-[#141413]">{target}</span>.
                Creating a draft release also creates the tag if it does not
                exist yet.
              </p>
            </div>

            <div className="flex flex-wrap items-end gap-3">
              <label className="min-w-[220px] flex-1 space-y-1.5 text-sm">
                <span className="font-medium text-[#141413]">Tag name</span>
                <input
                  className="border-border bg-background w-full rounded-lg border px-3 py-2"
                  placeholder="v1.2.0"
                  value={releaseTag}
                  onChange={(e) => setReleaseTag(e.target.value)}
                />
              </label>
              <Button
                type="button"
                variant="outline"
                disabled={
                  !releaseTag.trim() || tagExists || createTag.isPending
                }
                onClick={() => {
                  if (!projectId) return;
                  createTag.mutate({
                    projectId,
                    tag: releaseTag.trim(),
                    target,
                  });
                }}
              >
                {tagExists
                  ? "Tag already exists"
                  : createTag.isPending
                    ? "Creating tag…"
                    : "Create tag"}
              </Button>
            </div>
          </section>

          {notes ? (
            <section className="space-y-4 rounded-xl border border-[#d1cdc7] bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-display text-lg tracking-[-0.02em] text-[#141413]">
                  Draft release
                </h3>
                {generateChangelog.data?.compareUrl ? (
                  <a
                    href={generateChangelog.data.compareUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-sm text-[#696969] hover:text-[#141413]"
                  >
                    View compare on GitHub
                    <ExternalLink className="size-3.5" />
                  </a>
                ) : null}
              </div>

              <label className="block space-y-1.5 text-sm">
                <span className="font-medium text-[#141413]">Release title</span>
                <input
                  className="border-border bg-background w-full rounded-lg border px-3 py-2"
                  value={releaseName}
                  onChange={(e) => setReleaseName(e.target.value)}
                />
              </label>

              <label className="block space-y-1.5 text-sm">
                <span className="font-medium text-[#141413]">
                  Description (markdown)
                </span>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={16}
                  className="border-border bg-[#fcfbfa] w-full rounded-lg border px-3 py-3 font-mono text-sm leading-6 text-[#141413]"
                />
              </label>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-[#696969]">
                  Tag:{" "}
                  <span className="font-medium text-[#141413]">
                    {releaseTag.trim() || "(enter a tag above)"}
                  </span>
                  {tagExists ? " · exists on GitHub" : " · will be created"}
                </p>
                <Button
                  type="button"
                  disabled={
                    !notes.trim() ||
                    !releaseName.trim() ||
                    !releaseTag.trim() ||
                    createRelease.isPending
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
                    : "Create draft Release on GitHub"}
                </Button>
              </div>
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}
