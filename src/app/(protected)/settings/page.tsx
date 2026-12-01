"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Bell,
  Coins,
  KeyRound,
  Loader2,
  Plus,
  Trash2,
} from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";

import { api } from "@/trpc/react";
import { Button } from "@/components/ui/button";
import { AiCostDashboard } from "@/components/ai-cost-dashboard";
import { BuyCreditsDialog } from "@/components/buy-credits-dialog";
import { DeleteProjectDialog } from "@/components/delete-project-dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ThemeSelect } from "@/components/ui/theme-select";
import { GithubTokenGuide } from "@/components/github-token-guide";
import useProjects from "@/hooks/use-projects";
import { cn } from "@/lib/utils";

type SettingsTab = "plan" | "notifications" | "tokens" | "project";

type NotificationKey =
  | "emailNotifications"
  | "productUpdates"
  | "commitDigest"
  | "meetingAlerts"
  | "indexingAlerts";

const TABS: { id: SettingsTab; label: string; icon: typeof Coins }[] = [
  { id: "plan", label: "Plan", icon: Coins },
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "tokens", label: "Tokens", icon: KeyRound },
  { id: "project", label: "Project", icon: AlertTriangle },
];

const NOTIFICATION_ROWS: {
  key: NotificationKey;
  title: string;
  description: string;
}[] = [
  {
    key: "emailNotifications",
    title: "Email notifications",
    description: "Receive important account and project alerts by email.",
  },
  {
    key: "productUpdates",
    title: "Product updates",
    description: "Occasional notes about new Gitwork features.",
  },
  {
    key: "commitDigest",
    title: "Commit digests",
    description: "Summaries when your linked repos receive new commits.",
  },
  {
    key: "meetingAlerts",
    title: "Meeting alerts",
    description: "Notify when a meeting finishes processing.",
  },
  {
    key: "indexingAlerts",
    title: "Indexing alerts",
    description: "Notify when repo indexing completes or fails.",
  },
];

const PROVIDER_OPTIONS = [
  { value: "GITHUB", label: "GitHub" },
  { value: "GEMINI", label: "Gemini" },
  { value: "ASSEMBLYAI", label: "AssemblyAI" },
  { value: "CUSTOM", label: "Custom" },
];

function providerLabel(provider: string) {
  return (
    PROVIDER_OPTIONS.find((option) => option.value === provider)?.label ??
    provider
  );
}

function parseTab(raw: string | null): SettingsTab {
  if (
    raw === "plan" ||
    raw === "notifications" ||
    raw === "tokens" ||
    raw === "project"
  ) {
    return raw;
  }
  return "plan";
}

function Toggle({
  checked,
  onChange,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative h-7 w-12 shrink-0 rounded-full transition-colors",
        checked ? "bg-[#141413]" : "bg-[#d1cdc7]",
        disabled && "cursor-not-allowed opacity-50",
      )}
    >
      <span
        className={cn(
          "absolute top-0.5 left-0.5 size-6 rounded-full bg-white shadow transition-transform",
          checked && "translate-x-5",
        )}
      />
    </button>
  );
}

export default function SettingsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const utils = api.useUtils();
  const { project, projects, projectId, setProjectId } = useProjects();
  const { data: settings, isLoading: settingsLoading } =
    api.settings.getSettings.useQuery();
  const { data: credits, isLoading: creditsLoading } =
    api.settings.getCredits.useQuery();
  const { data: tokens, isLoading: tokensLoading } =
    api.settings.listTokens.useQuery();
  const { data: membership } = api.project.getMyMembership.useQuery(
    { projectId: projectId ?? "" },
    { enabled: Boolean(projectId) },
  );

  const [draft, setDraft] = useState({
    emailNotifications: true,
    productUpdates: false,
    commitDigest: true,
    meetingAlerts: true,
    indexingAlerts: true,
  });
  const [tokenName, setTokenName] = useState("");
  const [tokenProvider, setTokenProvider] = useState("GITHUB");
  const [tokenValue, setTokenValue] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [buyOpen, setBuyOpen] = useState(false);

  const activeTab = useMemo(() => {
    const creditsParam = searchParams.get("credits");
    if (creditsParam === "success" || creditsParam === "cancelled") {
      return "plan" as const;
    }
    const tab = parseTab(searchParams.get("tab"));
    if (tab === "project" && !project) return "plan" as const;
    return tab;
  }, [searchParams, project]);

  const setTab = (tab: SettingsTab) => {
    const params = new URLSearchParams(searchParams.toString());
    params.delete("credits");
    params.delete("session_id");
    if (tab === "plan") {
      params.delete("tab");
    } else {
      params.set("tab", tab);
    }
    const qs = params.toString();
    router.replace(qs ? `/settings?${qs}` : "/settings");
  };

  const confirmCheckout = api.billing.confirmCheckoutSession.useMutation({
    onSuccess: async (result) => {
      await Promise.all([
        utils.settings.getCredits.invalidate(),
        utils.settings.getProfile.invalidate(),
      ]);
      if (result.kind === "plan") {
        toast.success(
          result.plan === "BASIC"
            ? "Pro plan is active"
            : "Plus plan is active",
        );
      } else {
        toast.success("Credits added to your balance");
      }
    },
    onError: (error) => toast.error(error.message),
  });

  useEffect(() => {
    const creditsParam = searchParams.get("credits");
    if (creditsParam === "success") {
      const sessionId = searchParams.get("session_id");
      router.replace("/settings?tab=plan");
      if (sessionId) {
        confirmCheckout.mutate({ sessionId });
      } else {
        toast.message(
          "Payment received — refresh if your plan hasn’t updated yet",
        );
        void utils.settings.getCredits.invalidate();
        void utils.settings.getProfile.invalidate();
      }
    } else if (creditsParam === "cancelled") {
      toast.message("Checkout cancelled");
      router.replace("/settings?tab=plan");
    }
    // Intentionally omit confirmCheckout from deps — run once per return URL.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, router, utils.settings.getCredits, utils.settings.getProfile]);

  const isOwner = membership?.role === "OWNER";

  useEffect(() => {
    if (settings) setDraft(settings);
  }, [settings]);

  const updateSettings = api.settings.updateSettings.useMutation({
    onSuccess: async () => {
      await utils.settings.getSettings.invalidate();
      toast.success("Notification preferences saved");
    },
    onError: (error) => toast.error(error.message),
  });

  const addToken = api.settings.addToken.useMutation({
    onSuccess: async () => {
      setTokenName("");
      setTokenValue("");
      setTokenProvider("GITHUB");
      await utils.settings.listTokens.invalidate();
      toast.success("Token saved encrypted");
    },
    onError: (error) => toast.error(error.message),
  });

  const deleteToken = api.settings.deleteToken.useMutation({
    onSuccess: async () => {
      await utils.settings.listTokens.invalidate();
      toast.success("Token removed");
    },
    onError: (error) => toast.error(error.message),
  });

  const deleteProject = api.project.deleteProject.useMutation({
    onSuccess: () => {
      if (!project) return;
      toast.success("Project deleted");
      setDeleteOpen(false);
      const remaining = projects?.filter((p) => p.id !== project.id) ?? [];
      utils.project.getProjects.setData(undefined, remaining);
      setProjectId(remaining[0]?.id ?? "");
      void utils.project.getProjects.invalidate();
      void utils.project.getMeetings.invalidate();
      void utils.project.getCommits.invalidate();
      if (!remaining.length) {
        router.replace("/create");
      }
    },
    onError: (error) => toast.error(error.message || "Failed to delete project"),
  });

  const settingsDirty =
    settings &&
    (draft.emailNotifications !== settings.emailNotifications ||
      draft.productUpdates !== settings.productUpdates ||
      draft.commitDigest !== settings.commitDigest ||
      draft.meetingAlerts !== settings.meetingAlerts ||
      draft.indexingAlerts !== settings.indexingAlerts);

  const visibleTabs = TABS.filter(
    (tab) => tab.id !== "project" || Boolean(project),
  );

  return (
    <div className="space-y-6">
      <div
        role="tablist"
        aria-label="Settings sections"
        className="flex gap-1 overflow-x-auto border-b border-[#d1cdc7]"
      >
        {visibleTabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(tab.id)}
              className={cn(
                "inline-flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-medium transition-colors",
                active
                  ? "border-[#141413] text-[#141413]"
                  : "border-transparent text-[#696969] hover:text-[#141413]",
              )}
            >
              <Icon className="size-3.5" aria-hidden />
              {tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === "plan" ? (
        <section id="credits" className="space-y-4" role="tabpanel">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold tracking-[-0.02em] text-[#141413]">
                Plan & AI credits
              </h2>
              <p className="mt-0.5 text-sm text-[#696969]">
                Credits meter AI capacity. Zero credits stops new AI work —
                projects and past Q&A stay.
              </p>
            </div>
            <Button type="button" size="sm" onClick={() => setBuyOpen(true)}>
              Upgrade / top up
            </Button>
          </div>

          <div className="rounded-2xl border border-[#d1cdc7] bg-white p-5">
            {creditsLoading ? (
              <Skeleton className="h-8 w-40" />
            ) : (
              <>
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <p className="font-display text-2xl tracking-[-0.03em] text-[#141413]">
                    {(credits?.balance ?? 0).toLocaleString()}{" "}
                    <span className="text-sm font-medium text-[#696969]">
                      AI credits
                    </span>
                  </p>
                  <span className="rounded-md bg-[#141413] px-2 py-0.5 text-xs font-medium text-[#f3f0ee]">
                    {credits?.entitlements?.label ?? credits?.plan ?? "Free"}
                  </span>
                </div>
                <p className="mt-2 text-sm text-[#696969]">
                  {credits?.entitlements?.credits.mode === "period"
                    ? `Refreshes every ${credits.entitlements.credits.days ?? 30} days${
                        credits.creditPeriodEndsAt
                          ? ` · next ${new Date(credits.creditPeriodEndsAt).toLocaleDateString()}`
                          : ""
                      }`
                    : "Lifetime lifetime pool — top up or upgrade when empty"}
                  {" · "}
                  {(
                    credits?.entitlements?.maxFilesPerProject ?? 100
                  ).toLocaleString()}{" "}
                  files/project · {credits?.entitlements?.seats ?? 1} seat
                  {(credits?.entitlements?.seats ?? 1) === 1 ? "" : "s"} · Q&A{" "}
                  {credits?.entitlements?.qa ?? "basic"}
                </p>
              </>
            )}
          </div>

          <div className="rounded-2xl border border-[#d1cdc7] bg-white p-5">
            {creditsLoading ? (
              <div className="space-y-3">
                <Skeleton className="h-8 w-48" />
                <Skeleton className="h-20 w-full" />
                <Skeleton className="h-36 w-full" />
              </div>
            ) : (
              <AiCostDashboard
                spendByDay={credits?.spendByDay ?? []}
                dashboard={credits?.costDashboard}
              />
            )}
          </div>

          <div className="rounded-2xl border border-[#d1cdc7] bg-white">
            <div className="border-b border-[#e6e2dc] px-5 py-3">
              <h3 className="text-sm font-semibold tracking-[-0.02em] text-[#141413]">
                Recent usage
              </h3>
            </div>
            <div className="max-h-64 space-y-0 overflow-y-auto px-5 py-2">
              {creditsLoading ? (
                <div className="space-y-3 py-2">
                  <Skeleton className="h-8 w-full" />
                  <Skeleton className="h-8 w-full" />
                </div>
              ) : (credits?.transactions ?? []).length === 0 ? (
                <p className="py-4 text-sm text-[#696969]">No usage yet.</p>
              ) : (
                credits?.transactions.map((tx) => (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between gap-3 border-b border-[#f0ece7] py-3 text-sm last:border-0"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-[#141413]">{tx.reason}</p>
                      <p className="text-xs text-[#696969]">
                        {new Date(tx.createdAt).toLocaleString()}
                      </p>
                    </div>
                    <p
                      className={cn(
                        "shrink-0 font-medium",
                        tx.amount < 0 ? "text-[#cf4500]" : "text-emerald-700",
                      )}
                    >
                      {tx.amount > 0 ? `+${tx.amount}` : tx.amount}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
      ) : null}

      {activeTab === "notifications" ? (
        <section className="space-y-4" role="tabpanel">
          <div>
            <h2 className="text-base font-semibold tracking-[-0.02em] text-[#141413]">
              Notifications
            </h2>
            <p className="mt-0.5 text-sm text-[#696969]">
              Choose which email alerts you want from Gitwork.
            </p>
          </div>

          <div className="divide-y divide-[#e6e2dc] rounded-2xl border border-[#d1cdc7] bg-white">
            {settingsLoading
              ? Array.from({ length: 3 }).map((_, index) => (
                  <div key={index} className="flex items-center gap-4 p-4">
                    <div className="flex-1 space-y-2">
                      <Skeleton className="h-4 w-40" />
                      <Skeleton className="h-3 w-64" />
                    </div>
                    <Skeleton className="h-7 w-12 rounded-full" />
                  </div>
                ))
              : NOTIFICATION_ROWS.map((row) => (
                  <div
                    key={row.key}
                    className="flex items-center justify-between gap-4 p-4"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#141413]">
                        {row.title}
                      </p>
                      <p className="mt-0.5 text-sm text-[#696969]">
                        {row.description}
                      </p>
                    </div>
                    <Toggle
                      checked={draft[row.key]}
                      disabled={updateSettings.isPending}
                      onChange={(next) =>
                        setDraft((prev) => ({ ...prev, [row.key]: next }))
                      }
                    />
                  </div>
                ))}
          </div>

          <div className="flex justify-end">
            <Button
              type="button"
              disabled={!settingsDirty || updateSettings.isPending}
              onClick={() => updateSettings.mutate(draft)}
              className="bg-[#141413] text-[#f3f0ee] hover:bg-[#2a2928]"
            >
              {updateSettings.isPending ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Saving…
                </>
              ) : (
                "Save notifications"
              )}
            </Button>
          </div>
        </section>
      ) : null}

      {activeTab === "tokens" ? (
        <section className="space-y-4" role="tabpanel">
          <div>
            <h2 className="text-base font-semibold tracking-[-0.02em] text-[#141413]">
              API tokens
            </h2>
            <p className="mt-0.5 text-sm text-[#696969]">
              Encrypted with AES-256-GCM. Only the last four characters are
              shown after save. A GitHub token here is preferred for API calls.
            </p>
          </div>

          <form
            className="space-y-3 rounded-2xl border border-[#d1cdc7] bg-white p-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (!tokenName.trim() || !tokenValue.trim()) {
                toast.error("Name and token are required");
                return;
              }
              addToken.mutate({
                name: tokenName.trim(),
                provider: tokenProvider as
                  | "GITHUB"
                  | "GEMINI"
                  | "ASSEMBLYAI"
                  | "CUSTOM",
                token: tokenValue.trim(),
              });
            }}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="token-name"
                  className="text-xs font-semibold tracking-wide text-[#696969] uppercase"
                >
                  Label
                </label>
                <Input
                  id="token-name"
                  value={tokenName}
                  onChange={(event) => setTokenName(event.target.value)}
                  placeholder="Personal GitHub PAT"
                  className="border-[#d1cdc7] bg-[#f3f0ee]"
                />
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="token-provider"
                  className="text-xs font-semibold tracking-wide text-[#696969] uppercase"
                >
                  Provider
                </label>
                <ThemeSelect
                  id="token-provider"
                  value={tokenProvider}
                  onChange={setTokenProvider}
                  options={PROVIDER_OPTIONS}
                  aria-label="Token provider"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor="token-value"
                className="text-xs font-semibold tracking-wide text-[#696969] uppercase"
              >
                Secret
              </label>
              <Input
                id="token-value"
                type="password"
                autoComplete="off"
                value={tokenValue}
                onChange={(event) => setTokenValue(event.target.value)}
                placeholder={
                  tokenProvider === "GITHUB"
                    ? "github_pat_… or ghp_… (with Issues, PRs, Contents write)"
                    : "Paste token — never stored in plaintext"
                }
                className="border-[#d1cdc7] bg-[#f3f0ee] font-mono text-sm"
              />
            </div>
            <div className="flex justify-end">
              <Button
                type="submit"
                disabled={addToken.isPending}
                className="bg-[#141413] text-[#f3f0ee] hover:bg-[#2a2928]"
              >
                {addToken.isPending ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    Encrypting…
                  </>
                ) : (
                  <>
                    <Plus className="size-4" />
                    Add token
                  </>
                )}
              </Button>
            </div>
          </form>

          {tokenProvider === "GITHUB" ? (
            <details className="rounded-2xl border border-[#d1cdc7] bg-[#fcfbfa] px-4 py-3">
              <summary className="cursor-pointer text-sm font-medium text-[#141413]">
                How to create a GitHub PAT
              </summary>
              <div className="mt-3 border-t border-[#e6e2dc] pt-3">
                <GithubTokenGuide variant="full" />
              </div>
            </details>
          ) : null}

          <div className="overflow-hidden rounded-2xl border border-[#d1cdc7] bg-white">
            {tokensLoading ? (
              <div className="space-y-3 p-4">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : !tokens?.length ? (
              <p className="p-4 text-sm text-[#696969]">
                No tokens yet. Add a GitHub personal access token so write
                actions — issues, PR reviews, draft releases — work reliably.
              </p>
            ) : (
              <ul className="divide-y divide-[#e6e2dc]">
                {tokens.map((token) => (
                  <li
                    key={token.id}
                    className="flex items-center justify-between gap-3 p-4"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-[#141413]">
                        {token.name}
                      </p>
                      <p className="mt-0.5 text-xs text-[#696969]">
                        {providerLabel(token.provider)} · ••••{token.lastFour} ·{" "}
                        {new Date(token.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={deleteToken.isPending}
                      onClick={() =>
                        deleteToken.mutate({ tokenId: token.id })
                      }
                      className="text-[#696969] hover:bg-[#f3f0ee] hover:text-[#cf4500]"
                      aria-label={`Delete ${token.name}`}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      ) : null}

      {activeTab === "project" ? (
        <section className="space-y-4" role="tabpanel">
          {!project ? (
            <p className="rounded-2xl border border-[#d1cdc7] bg-white p-5 text-sm text-[#696969]">
              Open a project from Projects to manage danger-zone actions.
            </p>
          ) : (
            <>
              <div>
                <h2 className="text-base font-semibold tracking-[-0.02em] text-[#141413]">
                  Danger zone
                </h2>
                <p className="mt-0.5 text-sm text-[#696969]">
                  Irreversible actions for{" "}
                  <span className="font-medium text-[#141413]">
                    {project.name}
                  </span>
                  . Switch projects from the Projects page to manage a different
                  workspace.
                </p>
              </div>

              <div className="rounded-2xl border border-[#cf4500]/35 bg-[#cf4500]/5 p-4">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#141413]">
                      Delete this project
                    </p>
                    <p className="mt-0.5 text-sm text-[#696969]">
                      Soft-deletes the project and hides its meetings, commits,
                      and Q&amp;A from your workspace. Only owners can delete.
                    </p>
                  </div>
                  {isOwner ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={deleteProject.isPending}
                      onClick={() => setDeleteOpen(true)}
                      className="shrink-0 border-[#cf4500] text-[#cf4500] hover:bg-[#cf4500]/10 hover:text-[#cf4500]"
                    >
                      <Trash2 className="size-4" />
                      Delete project
                    </Button>
                  ) : (
                    <p className="shrink-0 text-sm text-[#696969]">
                      Ask an owner to delete this project.
                    </p>
                  )}
                </div>
              </div>

              <DeleteProjectDialog
                open={deleteOpen}
                projectName={project.name}
                isPending={deleteProject.isPending}
                onOpenChange={(nextOpen) => {
                  if (!deleteProject.isPending) {
                    setDeleteOpen(nextOpen);
                  }
                }}
                onConfirm={() => {
                  deleteProject.mutate({ projectId: project.id });
                }}
              />
            </>
          )}
        </section>
      ) : null}

      <BuyCreditsDialog open={buyOpen} onOpenChange={setBuyOpen} />
    </div>
  );
}
