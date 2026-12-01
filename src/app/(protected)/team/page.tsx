"use client";

import { useMemo, useRef, useState } from "react";
import Image from "next/image";
import {
  Check,
  Code2,
  Copy,
  Filter,
  Layers,
  Link2,
  MessageSquareText,
  MoreHorizontal,
  Play,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  UserPlus,
  Users,
  Video,
} from "lucide-react";
import { toast } from "sonner";

import useProjects from "@/hooks/use-projects";
import { usePlanEntitlements } from "@/hooks/use-plan-entitlements";
import { api } from "@/trpc/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";
import { PlanFeatureGate } from "@/components/plan-feature-gate";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { requiredPlanForSeats } from "@/lib/plans";
import { cn } from "@/lib/utils";

const SHARED_FEATURES = [
  {
    icon: MessageSquareText,
    title: "Q&A history",
    description: "Ask once, keep answers visible to everyone.",
  },
  {
    icon: Video,
    title: "Meetings & issues",
    description: "Upload recordings, extract issues, and share action items.",
  },
  {
    icon: Code2,
    title: "Commits & overview",
    description: "Track commits and get an AI-powered project overview.",
  },
  {
    icon: Layers,
    title: "Architecture",
    description: "Modules, dependencies, and risk notes in one place.",
  },
] as const;

function displayName(user: {
  firstName: string | null;
  lastName: string | null;
  emailAdress: string;
}) {
  const name = [user.firstName, user.lastName].filter(Boolean).join(" ");
  return name || user.emailAdress;
}

function inviteLinkFromToken(token: string) {
  if (typeof window === "undefined") return "";
  return `${window.location.origin}/invite/${token}`;
}

function TeamHeroArt() {
  return (
    <Image
      src="/team-collaboration-monochrome-transparent.svg"
      alt=""
      width={403}
      height={236}
      aria-hidden
      className="hidden h-[240px] w-auto max-w-[420px] shrink-0 object-contain lg:block"
      priority
    />
  );
}

export default function TeamPage() {
  const { project, projectId, projects, setProjectId } = useProjects();
  const { entitlements, isFetched: planFetched } = usePlanEntitlements();
  const canInvite = entitlements.seats > 1;
  const utils = api.useUtils();
  const [copied, setCopied] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<"ALL" | "OWNER" | "MEMBER">(
    "ALL",
  );
  const [actionsFor, setActionsFor] = useState<string | null>(null);
  const sharedRef = useRef<HTMLElement>(null);

  const { data: membership, isLoading: membershipLoading } =
    api.project.getMyMembership.useQuery(
      { projectId: projectId ?? "" },
      { enabled: Boolean(projectId) },
    );

  const { data: members, isLoading: membersLoading } =
    api.project.getMembers.useQuery(
      { projectId: projectId ?? "" },
      { enabled: Boolean(projectId) },
    );

  const isOwner = membership?.role === "OWNER";

  const { data: activeInvite, isLoading: inviteLoading } =
    api.project.getActiveInvite.useQuery(
      { projectId: projectId ?? "" },
      { enabled: Boolean(projectId) && isOwner },
    );

  const inviteUrl = useMemo(
    () => (activeInvite ? inviteLinkFromToken(activeInvite.token) : ""),
    [activeInvite],
  );

  const getOrCreateInvite = api.project.getOrCreateInvite.useMutation({
    onSuccess: () => {
      void utils.project.getActiveInvite.invalidate({
        projectId: projectId ?? "",
      });
      toast.success("Invite link ready");
    },
    onError: (err) => toast.error(err.message || "Failed to create invite"),
  });

  const regenerateInvite = api.project.regenerateInvite.useMutation({
    onSuccess: () => {
      void utils.project.getActiveInvite.invalidate({
        projectId: projectId ?? "",
      });
      toast.success("Invite link regenerated");
    },
    onError: (err) => toast.error(err.message || "Failed to regenerate"),
  });

  const revokeInvite = api.project.revokeInvite.useMutation({
    onSuccess: () => {
      void utils.project.getActiveInvite.invalidate({
        projectId: projectId ?? "",
      });
      toast.success("Invite link revoked");
      setInviteOpen(false);
    },
    onError: (err) => toast.error(err.message || "Failed to revoke"),
  });

  const updateRole = api.project.updateMemberRole.useMutation({
    onSuccess: () => {
      void utils.project.getMembers.invalidate({ projectId: projectId ?? "" });
      void utils.project.getMyMembership.invalidate({
        projectId: projectId ?? "",
      });
      setActionsFor(null);
      toast.success("Role updated");
    },
    onError: (err) => toast.error(err.message || "Failed to update role"),
  });

  const removeMember = api.project.removeMember.useMutation({
    onSuccess: () => {
      void utils.project.getMembers.invalidate({ projectId: projectId ?? "" });
      setActionsFor(null);
      toast.success("Member removed");
    },
    onError: (err) => toast.error(err.message || "Failed to remove member"),
  });

  const leaveProject = api.project.leaveProject.useMutation({
    onSuccess: () => {
      toast.success("Left project");
      const remaining = projects?.filter((p) => p.id !== projectId) ?? [];
      void utils.project.getProjects.invalidate();
      setProjectId(remaining[0]?.id ?? "");
    },
    onError: (err) => toast.error(err.message || "Failed to leave project"),
  });

  async function copyInvite() {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      toast.success("Invite link copied");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not copy link");
    }
  }

  function openInvite() {
    if (!isOwner) {
      toast.message("Only owners can invite members");
      return;
    }
    if (!canInvite) {
      toast.message("Upgrade to Pro to invite teammates");
      return;
    }
    setInviteOpen(true);
  }

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (members ?? []).filter((member) => {
      if (roleFilter !== "ALL" && member.role !== roleFilter) return false;
      if (!q) return true;
      const name = displayName(member.user).toLowerCase();
      const email = member.user.emailAdress.toLowerCase();
      return name.includes(q) || email.includes(q);
    });
  }, [members, search, roleFilter]);

  const memberCount = members?.length ?? 0;

  if (!projectId) {
    return (
      <EmptyState
        icon={Users}
        title="Select a project"
        description="Choose a project to build your team."
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Team"
        description="Work together on your project — share Q&A, meetings, commits, and architecture with your team."
        className="border-b-0 pb-0"
        actions={
          isOwner ? (
            <Button
              type="button"
              className="h-10 rounded-[20px]"
              onClick={openInvite}
              disabled={membershipLoading || !planFetched}
            >
              <UserPlus className="size-4" />
              Invite members
            </Button>
          ) : null
        }
      />

      {membershipLoading || !planFetched ? (
        <Skeleton className="h-40 w-full rounded-2xl" />
      ) : isOwner && !canInvite ? (
        <PlanFeatureGate
          icon={Users}
          title="Build your team on Pro"
          description={`Your ${entitlements.label} plan includes ${entitlements.seats} seat. Upgrade to invite collaborators and share this project.`}
          requiredPlan={requiredPlanForSeats()}
          ctaLabel="Upgrade for team seats"
        />
      ) : (
        <section className="overflow-hidden rounded-2xl border border-[#d1cdc7] bg-[linear-gradient(120deg,#fcfbfa_0%,#f3f0ee_55%,#eceae6_100%)] px-6 py-6 sm:px-8">
          <div className="flex items-center justify-between gap-8">
            <div className="min-w-0 max-w-xl">
              <h2 className="font-display text-2xl tracking-[-0.03em] text-[#141413]">
                Build your team
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#696969]">
                Invite collaborators, share project context, and start working
                together instantly.
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                {isOwner ? (
                  <Button
                    type="button"
                    className="h-10 rounded-[20px]"
                    onClick={openInvite}
                  >
                    <UserPlus className="size-4" />
                    Create a team
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant="outline"
                  className="h-10 rounded-[20px] border-[#d1cdc7] bg-white/70"
                  onClick={() =>
                    sharedRef.current?.scrollIntoView({
                      behavior: "smooth",
                      block: "start",
                    })
                  }
                >
                  <Play className="size-3.5 fill-current" />
                  How it works
                </Button>
              </div>
            </div>
            <TeamHeroArt />
          </div>
        </section>
      )}

      <section ref={sharedRef} className="space-y-3">
        <h2 className="font-display text-lg tracking-[-0.02em] text-[#141413]">
          Shared workspace
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {SHARED_FEATURES.map((feature) => (
            <li
              key={feature.title}
              className="rounded-2xl border border-[#d1cdc7] bg-white p-4"
            >
              <div className="flex size-9 items-center justify-center rounded-xl bg-[#f3f0ee] text-[#141413]">
                <feature.icon className="size-4" aria-hidden />
              </div>
              <p className="mt-3 text-sm font-semibold text-[#141413]">
                {feature.title}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#696969]">
                {feature.description}
              </p>
            </li>
          ))}
        </ul>
      </section>

      <section className="overflow-hidden rounded-2xl border border-[#d1cdc7] bg-white">
        <div className="flex flex-col gap-4 border-b border-[#eceae6] px-5 py-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-lg tracking-[-0.02em] text-[#141413]">
                Members
              </h2>
              <span className="rounded-full bg-[#eceae6] px-2 py-0.5 text-[11px] font-medium text-[#696969]">
                {memberCount} {memberCount === 1 ? "member" : "members"}
              </span>
            </div>
            <p className="mt-1 text-sm text-[#696969]">
              Manage your project team, roles, and access.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[180px] flex-1 sm:flex-none">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-[#696969]" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search members..."
                className="h-9 rounded-xl border-[#d1cdc7] bg-[#fcfbfa] pl-9 text-sm"
              />
            </div>
            <label className="relative inline-flex items-center">
              <Filter className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-[#696969]" />
              <select
                value={roleFilter}
                onChange={(e) =>
                  setRoleFilter(e.target.value as "ALL" | "OWNER" | "MEMBER")
                }
                className="h-9 appearance-none rounded-xl border border-[#d1cdc7] bg-[#fcfbfa] pr-8 pl-9 text-sm text-[#141413] outline-none"
              >
                <option value="ALL">All roles</option>
                <option value="OWNER">Owners</option>
                <option value="MEMBER">Members</option>
              </select>
            </label>
            {isOwner && canInvite ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 rounded-xl border-[#d1cdc7] bg-[#f3f0ee] text-[#141413] hover:bg-[#eceae6]"
                onClick={openInvite}
              >
                <UserPlus className="size-3.5" />
                Invite member
              </Button>
            ) : null}
          </div>
        </div>

        {membersLoading ? (
          <div className="space-y-3 p-5">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-14 w-full rounded-xl" />
            ))}
          </div>
        ) : filteredMembers.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-[#696969]">
            No members match your search.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead>
                <tr className="border-b border-[#eceae6] text-[11px] font-semibold tracking-wide text-[#696969] uppercase">
                  <th className="px-5 py-3 font-semibold">Name</th>
                  <th className="px-3 py-3 font-semibold">Role</th>
                  <th className="px-3 py-3 font-semibold">Access</th>
                  <th className="px-3 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredMembers.map((member) => {
                  const isSelf = member.userId === membership?.userId;
                  const menuOpen = actionsFor === member.id;
                  return (
                    <tr
                      key={member.id}
                      className="border-b border-[#eceae6] last:border-b-0"
                    >
                      <td className="px-5 py-3.5">
                        <div className="flex min-w-0 items-center gap-3">
                          {member.user.imageUrl ? (
                            <Image
                              src={member.user.imageUrl}
                              alt=""
                              className="size-9 rounded-full"
                              width={36}
                              height={36}
                            />
                          ) : (
                            <div className="flex size-9 items-center justify-center rounded-full bg-[#eceae6] text-xs font-bold text-[#141413]">
                              {displayName(member.user)[0]?.toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="truncate font-medium text-[#141413]">
                              {displayName(member.user)}
                              {isSelf ? (
                                <span className="text-[#696969]"> (you)</span>
                              ) : null}
                            </p>
                            <p className="truncate text-xs text-[#696969]">
                              {member.user.emailAdress}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3.5">
                        <span
                          className={cn(
                            "inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                            member.role === "OWNER"
                              ? "bg-[#141413] text-[#f3f0ee]"
                              : "bg-[#eceae6] text-[#696969]",
                          )}
                        >
                          {member.role === "OWNER" ? "Owner" : "Member"}
                        </span>
                      </td>
                      <td className="px-3 py-3.5">
                        <span className="inline-flex items-center gap-1.5 text-[#696969]">
                          <Shield className="size-3.5" />
                          {member.role === "OWNER"
                            ? "Full access"
                            : "Shared access"}
                        </span>
                      </td>
                      <td className="px-3 py-3.5">
                        <span className="inline-flex items-center gap-1.5 text-[#141413]">
                          <span className="size-1.5 rounded-full bg-emerald-500" />
                          Active
                        </span>
                      </td>
                      <td className="relative px-5 py-3.5 text-right">
                        {isOwner && !isSelf ? (
                          <div className="inline-block text-left">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="size-8 rounded-lg p-0"
                              onClick={() =>
                                setActionsFor(menuOpen ? null : member.id)
                              }
                            >
                              <MoreHorizontal className="size-4" />
                              <span className="sr-only">Actions</span>
                            </Button>
                            {menuOpen ? (
                              <div className="absolute top-12 right-5 z-10 min-w-[160px] rounded-xl border border-[#d1cdc7] bg-white p-1 shadow-md">
                                <button
                                  type="button"
                                  className="block w-full rounded-lg px-3 py-2 text-left text-sm text-[#141413] hover:bg-[#f3f0ee]"
                                  disabled={updateRole.isPending}
                                  onClick={() =>
                                    updateRole.mutate({
                                      projectId,
                                      userId: member.userId,
                                      role:
                                        member.role === "OWNER"
                                          ? "MEMBER"
                                          : "OWNER",
                                    })
                                  }
                                >
                                  Make{" "}
                                  {member.role === "OWNER"
                                    ? "member"
                                    : "owner"}
                                </button>
                                <button
                                  type="button"
                                  className="block w-full rounded-lg px-3 py-2 text-left text-sm text-[#cf4500] hover:bg-[#cf4500]/10"
                                  disabled={removeMember.isPending}
                                  onClick={() => {
                                    if (
                                      !confirm(
                                        `Remove ${displayName(member.user)} from this project?`,
                                      )
                                    ) {
                                      return;
                                    }
                                    removeMember.mutate({
                                      projectId,
                                      userId: member.userId,
                                    });
                                  }}
                                >
                                  Remove
                                </button>
                              </div>
                            ) : null}
                          </div>
                        ) : (
                          <span className="text-xs text-[#b8b3ab]">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="border-t border-[#eceae6] px-5 py-4">
          <Button
            type="button"
            variant="outline"
            className="h-9 rounded-xl border-[#cf4500]/30 text-[#cf4500] hover:bg-[#cf4500]/10 hover:text-[#cf4500]"
            disabled={leaveProject.isPending}
            onClick={() => {
              if (
                !confirm(
                  `Leave "${project?.name}"? You’ll lose access until invited again.`,
                )
              ) {
                return;
              }
              leaveProject.mutate({ projectId });
            }}
          >
            <Trash2 className="size-3.5" />
            Leave project
          </Button>
        </div>
      </section>

      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-display">Invite members</DialogTitle>
            <DialogDescription>
              Share this link. New members join with shared access to Q&A,
              meetings, commits, and architecture. {entitlements.seats} seats on{" "}
              {entitlements.label}.
            </DialogDescription>
          </DialogHeader>

          {inviteLoading ? (
            <Skeleton className="h-10 w-full rounded-xl" />
          ) : inviteUrl ? (
            <div className="space-y-3">
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  readOnly
                  value={inviteUrl}
                  className="h-10 rounded-xl border-[#d1cdc7] font-mono text-xs"
                />
                <Button
                  type="button"
                  className="h-10 rounded-[20px]"
                  onClick={() => void copyInvite()}
                >
                  {copied ? (
                    <Check className="size-4" />
                  ) : (
                    <Copy className="size-4" />
                  )}
                  {copied ? "Copied" : "Copy link"}
                </Button>
              </div>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="rounded-[20px]"
                  disabled={regenerateInvite.isPending}
                  onClick={() => {
                    if (
                      !confirm(
                        "Regenerate the invite link? The current link will stop working.",
                      )
                    ) {
                      return;
                    }
                    regenerateInvite.mutate({ projectId });
                  }}
                >
                  <RefreshCw className="size-3.5" />
                  Regenerate
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="rounded-[20px] text-[#cf4500] hover:bg-[#cf4500]/10 hover:text-[#cf4500]"
                  disabled={revokeInvite.isPending}
                  onClick={() => {
                    if (!confirm("Revoke the invite link?")) return;
                    revokeInvite.mutate({ projectId });
                  }}
                >
                  <Trash2 className="size-3.5" />
                  Revoke
                </Button>
              </div>
            </div>
          ) : (
            <Button
              type="button"
              className="h-10 rounded-[20px]"
              disabled={getOrCreateInvite.isPending}
              onClick={() => getOrCreateInvite.mutate({ projectId })}
            >
              <Link2 className="size-4" />
              {getOrCreateInvite.isPending
                ? "Creating…"
                : "Create invite link"}
            </Button>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
