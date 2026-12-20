"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Bell,
  CreditCard,
  KeyRound,
  Loader2,
  Plus,
  ShieldCheck,
  Trash2,
  UserRound,
} from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";

import { api } from "@/trpc/react";
import { Button } from "@/components/ui/button";
import { AiCostDashboard } from "@/components/ai-cost-dashboard";
import { BuyCreditsDialog } from "@/components/buy-credits-dialog";
import { DeleteProjectDialog } from "@/components/delete-project-dialog";
import { PromoSubscriptionCard } from "@/components/promo-subscription-card";
import { Skeleton } from "@/components/ui/skeleton";
import { ThemeSelect } from "@/components/ui/theme-select";
import { GithubTokenGuide } from "@/components/github-token-guide";
import { AccountSecurityPanel } from "@/components/settings/account-security";
import {
  CountryCombobox,
  ProfileAvatar,
  SettingsCard,
  SettingsField,
  SettingsInput,
  SettingsNavButton,
  SettingsPageHeader,
} from "@/components/settings/settings-ui";
import useProjects from "@/hooks/use-projects";
import {
  BILLING_COUNTRIES,
  currencyDisplayLabel,
  currencyFromCountry,
  suggestCountryFromBrowser,
} from "@/lib/billing-currency";
import { cn } from "@/lib/utils";

type SettingsTab =
  | "profile"
  | "security"
  | "plan"
  | "notifications"
  | "tokens"
  | "project";

type NotificationKey =
  | "emailNotifications"
  | "productUpdates"
  | "commitDigest"
  | "meetingAlerts"
  | "indexingAlerts";

const ACCOUNT_NAV: {
  id: Exclude<SettingsTab, "project">;
  label: string;
  icon: typeof UserRound;
}[] = [
  { id: "profile", label: "Profile", icon: UserRound },
  { id: "security", label: "Account & security", icon: ShieldCheck },
  { id: "plan", label: "Plan & billing", icon: CreditCard },
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "tokens", label: "API tokens", icon: KeyRound },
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

const TAB_META: Record<
  SettingsTab,
  { crumb: string; title: string; description: string }
> = {
  profile: {
    crumb: "Settings / Profile",
    title: "Profile settings",
    description: "Manage your personal information and regional preferences.",
  },
  security: {
    crumb: "Settings / Account & security",
    title: "Account & security",
    description:
      "Connect Google, add a password, and turn on two-factor authentication.",
  },
  plan: {
    crumb: "Settings / Plan & billing",
    title: "Plan & billing",
    description:
      "View your plan, AI credit balance, and usage. Upgrade or top up anytime.",
  },
  notifications: {
    crumb: "Settings / Notifications",
    title: "Notifications",
    description: "Choose which email alerts you want from Gitwork.",
  },
  tokens: {
    crumb: "Settings / API tokens",
    title: "API tokens",
    description:
      "Encrypted with AES-256-GCM. Only the last four characters are shown after save.",
  },
  project: {
    crumb: "Settings / Project",
    title: "Project settings",
    description: "Workspace-level actions for the project you’re currently in.",
  },
};

function providerLabel(provider: string) {
  return (
    PROVIDER_OPTIONS.find((option) => option.value === provider)?.label ??
    provider
  );
}

function parseTab(raw: string | null): SettingsTab {
  if (
    raw === "plan" ||
    raw === "profile" ||
    raw === "security" ||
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
        "relative h-7 w-11 shrink-0 rounded-full transition-colors duration-150",
        checked ? "bg-[#171717]" : "bg-[#E2E0DC]",
        disabled && "cursor-not-allowed opacity-50",
      )}
    >
      <span
        className={cn(
          "absolute top-0.5 left-0.5 size-6 rounded-full bg-white shadow-sm transition-transform duration-150",
          checked && "translate-x-4",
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
  const { data: profile, isLoading: profileLoading } =
    api.settings.getProfile.useQuery();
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
  const [countryDraft, setCountryDraft] = useState<string>("");
  const [tokenName, setTokenName] = useState("");
  const [tokenProvider, setTokenProvider] = useState("GITHUB");
  const [tokenValue, setTokenValue] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [buyOpen, setBuyOpen] = useState(false);
  const [didSuggestCountry, setDidSuggestCountry] = useState(false);

  const updateProfile = api.settings.updateProfile.useMutation({
    onSuccess: async (result) => {
      await Promise.all([
        utils.settings.getProfile.invalidate(),
        utils.billing.getCatalog.invalidate(),
      ]);
      toast.success(
        `Regional preferences saved · ${result.billingCurrency.toUpperCase()}`,
      );
    },
    onError: (err) => toast.error(err.message),
  });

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
    const promoParam = searchParams.get("promo");
    if (promoParam === "success") {
      toast.success("Free Pro month activated — welcome aboard");
      router.replace("/settings?tab=plan");
      void utils.settings.getCredits.invalidate();
      void utils.promo.getMySubscription.invalidate();
      void utils.promo.getEligibility.invalidate();
      return;
    }
    if (promoParam === "cancelled") {
      toast.message("Promo checkout cancelled — your spot was not claimed");
      router.replace("/settings?tab=plan");
      return;
    }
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
  }, [
    searchParams,
    router,
    confirmCheckout,
    utils.promo.getEligibility,
    utils.promo.getMySubscription,
    utils.settings.getCredits,
    utils.settings.getProfile,
  ]);

  const isOwner = membership?.role === "OWNER";

  useEffect(() => {
    if (!profile || didSuggestCountry) return;
    if (profile.preferredCountry) {
      setCountryDraft(profile.preferredCountry);
      setDidSuggestCountry(true);
      return;
    }
    const suggested = suggestCountryFromBrowser();
    setCountryDraft(suggested);
    setDidSuggestCountry(true);
    updateProfile.mutate({ preferredCountry: suggested });
  }, [profile, didSuggestCountry, updateProfile]);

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

  const countryDirty =
    Boolean(countryDraft) &&
    countryDraft !== (profile?.preferredCountry ?? "");

  const billingCurrency = currencyFromCountry(
    countryDraft || profile?.preferredCountry,
  );

  const meta = TAB_META[activeTab];
  const countries = profile?.countries ?? BILLING_COUNTRIES;

  const displayName =
    profile?.name ||
    [profile?.firstName, profile?.lastName].filter(Boolean).join(" ") ||
    profile?.email?.split("@")[0] ||
    "Account";

  return (
    <div
      className={cn(
        "w-full max-w-5xl",
        "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-300",
      )}
    >
      <div className="flex flex-col gap-6 lg:flex-row lg:gap-8">
        {/* Mobile / tablet nav */}
        <div className="lg:hidden">
          <label htmlFor="settings-nav-mobile" className="sr-only">
            Settings section
          </label>
          <select
            id="settings-nav-mobile"
            value={activeTab}
            onChange={(e) => setTab(e.target.value as SettingsTab)}
            className="h-10 w-full rounded-lg border border-[#E2E0DC] bg-white px-3 text-sm text-[#171717] outline-none focus-visible:border-[#171717] focus-visible:ring-[3px] focus-visible:ring-[#171717]/10"
          >
            <optgroup label="Account">
              {ACCOUNT_NAV.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </optgroup>
            {project ? (
              <optgroup label="Workspace">
                <option value="project">Project settings</option>
              </optgroup>
            ) : null}
          </select>
        </div>

        {/* Desktop settings nav */}
        <aside className="hidden w-[212px] shrink-0 lg:block">
          <nav
            aria-label="Settings"
            className="sticky top-6 space-y-6 border-r border-[#E2E0DC] pr-5"
          >
            <div className="space-y-1">
              <p className="px-2.5 pb-1 text-[11px] font-semibold tracking-[0.08em] text-[#737373] uppercase">
                Account
              </p>
              <div role="tablist" aria-orientation="vertical" className="space-y-0.5">
                {ACCOUNT_NAV.map((item) => (
                  <SettingsNavButton
                    key={item.id}
                    active={activeTab === item.id}
                    icon={item.icon}
                    label={item.label}
                    onClick={() => setTab(item.id)}
                  />
                ))}
              </div>
            </div>

            {project ? (
              <div className="space-y-1">
                <p className="px-2.5 pb-1 text-[11px] font-semibold tracking-[0.08em] text-[#737373] uppercase">
                  Workspace
                </p>
                <div role="tablist" aria-orientation="vertical">
                  <SettingsNavButton
                    active={activeTab === "project"}
                    icon={AlertTriangle}
                    label="Project settings"
                    onClick={() => setTab("project")}
                  />
                </div>
              </div>
            ) : null}
          </nav>
        </aside>

        <div className="min-w-0 flex-1 space-y-6">
          <SettingsPageHeader
            breadcrumb={meta.crumb}
            title={meta.title}
            description={meta.description}
            actions={
              activeTab === "plan" ? (
                <Button
                  type="button"
                  className="h-9 rounded-lg bg-[#171717] px-3 text-sm text-white hover:bg-[#303030]"
                  onClick={() => setBuyOpen(true)}
                >
                  Upgrade / top up
                </Button>
              ) : null
            }
          />

          {activeTab === "security" ? (
            <div className="space-y-6" role="tabpanel">
              <AccountSecurityPanel />
            </div>
          ) : null}

          {activeTab === "profile" ? (
            <div className="space-y-6" role="tabpanel">
              <SettingsCard
                title="Personal information"
                description="Your identity is managed by your sign-in provider and stays in sync automatically."
              >
                {profileLoading ? (
                  <div className="flex items-center gap-4">
                    <Skeleton className="size-14 rounded-full" />
                    <div className="space-y-2">
                      <Skeleton className="h-4 w-40" />
                      <Skeleton className="h-3 w-56" />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-6">
                    <div className="flex items-center gap-4">
                      <ProfileAvatar
                        name={displayName}
                        email={profile?.email}
                        picture={profile?.picture}
                      />
                      <div className="min-w-0">
                        <p className="truncate text-base font-semibold text-[#171717]">
                          {displayName}
                        </p>
                        <p className="truncate text-sm text-[#737373]">
                          {profile?.email}
                        </p>
                        {(profile?.authProviders?.length ?? 0) > 0 ? (
                          <p className="mt-1 text-[12px] text-[#737373]">
                            Signed in with{" "}
                            {profile?.authProviders.join(" · ")}
                            {" · "}
                            <button
                              type="button"
                              className="font-medium text-[#171717] underline-offset-2 hover:underline"
                              onClick={() => setTab("security")}
                            >
                              Manage sign-in
                            </button>
                          </p>
                        ) : null}
                      </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <SettingsField
                        label="Full name"
                        htmlFor="profile-name"
                        hint="Synced from your identity provider. Not editable here."
                      >
                        <SettingsInput
                          id="profile-name"
                          readOnly
                          value={displayName}
                        />
                      </SettingsField>
                      <SettingsField
                        label="Email address"
                        htmlFor="profile-email"
                        hint="Used for alerts and billing receipts."
                      >
                        <SettingsInput
                          id="profile-email"
                          readOnly
                          value={profile?.email ?? ""}
                        />
                      </SettingsField>
                    </div>
                  </div>
                )}
              </SettingsCard>

              <SettingsCard
                title="Regional preferences"
                description="Manage your country and billing currency for future purchases."
                footer={
                  <Button
                    type="button"
                    className="h-9 rounded-lg bg-[#171717] px-3 text-sm text-white hover:bg-[#303030] disabled:opacity-40"
                    disabled={
                      !countryDirty ||
                      updateProfile.isPending ||
                      profileLoading
                    }
                    onClick={() =>
                      updateProfile.mutate({ preferredCountry: countryDraft })
                    }
                  >
                    {updateProfile.isPending ? (
                      <>
                        <Loader2 className="size-4 animate-spin" />
                        Saving…
                      </>
                    ) : (
                      "Save changes"
                    )}
                  </Button>
                }
              >
                {profileLoading && !countryDraft ? (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Skeleton className="h-16 w-full" />
                    <Skeleton className="h-16 w-full" />
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <SettingsField
                        label="Country"
                        htmlFor="profile-country"
                      >
                        <CountryCombobox
                          value={countryDraft}
                          onChange={setCountryDraft}
                          options={countries}
                          disabled={updateProfile.isPending}
                        />
                      </SettingsField>
                      <SettingsField
                        label="Billing currency"
                        htmlFor="profile-currency"
                        hint="Derived from your country and used at Stripe checkout."
                      >
                        <SettingsInput
                          id="profile-currency"
                          readOnly
                          value={currencyDisplayLabel(billingCurrency)}
                        />
                      </SettingsField>
                    </div>
                    <p className="text-[12px] leading-relaxed text-[#737373]">
                      Plan and credit top-up prices are shown and charged in
                      this currency. Changing your country updates future
                      checkouts immediately after you save.
                    </p>
                  </div>
                )}
              </SettingsCard>
            </div>
          ) : null}

          {activeTab === "plan" ? (
            <div id="credits" className="space-y-6" role="tabpanel">
              <SettingsCard title="Current plan">
                {creditsLoading ? (
                  <Skeleton className="h-20 w-full" />
                ) : (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <p className="text-2xl font-semibold tracking-[-0.03em] text-[#171717]">
                        {(credits?.balance ?? 0).toLocaleString()}{" "}
                        <span className="text-sm font-medium text-[#737373]">
                          AI credits
                        </span>
                      </p>
                      <span className="rounded-md bg-[#171717] px-2 py-0.5 text-[11px] font-semibold tracking-wide text-white uppercase">
                        {credits?.entitlements?.label ??
                          credits?.plan ??
                          "Free"}
                      </span>
                    </div>
                    <p className="text-sm text-[#737373]">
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
                      {(credits?.entitlements?.seats ?? 1) === 1 ? "" : "s"} ·
                      Q&A {credits?.entitlements?.qa ?? "basic"}
                      {profile?.billingCurrency ? (
                        <>
                          {" · "}
                          Prices in{" "}
                          <button
                            type="button"
                            className="font-medium text-[#171717] underline-offset-2 hover:underline"
                            onClick={() => setTab("profile")}
                          >
                            {profile.billingCurrency.toUpperCase()}
                          </button>
                        </>
                      ) : null}
                    </p>
                  </div>
                )}
              </SettingsCard>

              <PromoSubscriptionCard />

              <SettingsCard title="AI cost dashboard">
                {creditsLoading ? (
                  <div className="space-y-3">
                    <Skeleton className="h-8 w-48" />
                    <Skeleton className="h-36 w-full" />
                  </div>
                ) : (
                  <AiCostDashboard
                    spendByDay={credits?.spendByDay ?? []}
                    dashboard={credits?.costDashboard}
                  />
                )}
              </SettingsCard>

              <SettingsCard title="Recent usage">
                <div className="max-h-64 overflow-y-auto">
                  {creditsLoading ? (
                    <div className="space-y-3">
                      <Skeleton className="h-8 w-full" />
                      <Skeleton className="h-8 w-full" />
                    </div>
                  ) : (credits?.transactions ?? []).length === 0 ? (
                    <p className="text-sm text-[#737373]">No usage yet.</p>
                  ) : (
                    credits?.transactions.map((tx) => (
                      <div
                        key={tx.id}
                        className="flex items-center justify-between gap-3 border-b border-[#F0EFED] py-3 text-sm last:border-0"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-[#171717]">
                            {tx.reason}
                          </p>
                          <p className="text-[12px] text-[#737373]">
                            {new Date(tx.createdAt).toLocaleString()}
                          </p>
                        </div>
                        <p
                          className={cn(
                            "shrink-0 font-medium",
                            tx.amount < 0
                              ? "text-[#cf4500]"
                              : "text-emerald-700",
                          )}
                        >
                          {tx.amount > 0 ? `+${tx.amount}` : tx.amount}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </SettingsCard>
            </div>
          ) : null}

          {activeTab === "notifications" ? (
            <div className="space-y-6" role="tabpanel">
              <SettingsCard
                title="Email alerts"
                footer={
                  <Button
                    type="button"
                    disabled={!settingsDirty || updateSettings.isPending}
                    onClick={() => updateSettings.mutate(draft)}
                    className="h-9 rounded-lg bg-[#171717] px-3 text-sm text-white hover:bg-[#303030] disabled:opacity-40"
                  >
                    {updateSettings.isPending ? (
                      <>
                        <Loader2 className="size-4 animate-spin" />
                        Saving…
                      </>
                    ) : (
                      "Save changes"
                    )}
                  </Button>
                }
              >
                <div className="divide-y divide-[#F0EFED]">
                  {settingsLoading
                    ? Array.from({ length: 3 }).map((_, index) => (
                        <div
                          key={index}
                          className="flex items-center gap-4 py-4 first:pt-0 last:pb-0"
                        >
                          <div className="flex-1 space-y-2">
                            <Skeleton className="h-4 w-40" />
                            <Skeleton className="h-3 w-64" />
                          </div>
                          <Skeleton className="h-7 w-11 rounded-full" />
                        </div>
                      ))
                    : NOTIFICATION_ROWS.map((row) => (
                        <div
                          key={row.key}
                          className="flex items-center justify-between gap-4 py-4 first:pt-0 last:pb-0"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-[#171717]">
                              {row.title}
                            </p>
                            <p className="mt-0.5 text-sm text-[#737373]">
                              {row.description}
                            </p>
                          </div>
                          <Toggle
                            checked={draft[row.key]}
                            disabled={updateSettings.isPending}
                            onChange={(next) =>
                              setDraft((prev) => ({
                                ...prev,
                                [row.key]: next,
                              }))
                            }
                          />
                        </div>
                      ))}
                </div>
              </SettingsCard>
            </div>
          ) : null}

          {activeTab === "tokens" ? (
            <div className="space-y-6" role="tabpanel">
              <SettingsCard title="Add token">
                <form
                  className="space-y-4"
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
                  <div className="grid gap-4 sm:grid-cols-2">
                    <SettingsField label="Label" htmlFor="token-name">
                      <SettingsInput
                        id="token-name"
                        value={tokenName}
                        onChange={(event) => setTokenName(event.target.value)}
                        placeholder="Personal GitHub PAT"
                      />
                    </SettingsField>
                    <SettingsField label="Provider" htmlFor="token-provider">
                      <ThemeSelect
                        id="token-provider"
                        value={tokenProvider}
                        onChange={setTokenProvider}
                        options={PROVIDER_OPTIONS}
                        aria-label="Token provider"
                      />
                    </SettingsField>
                  </div>
                  <SettingsField label="Secret" htmlFor="token-value">
                    <SettingsInput
                      id="token-value"
                      type="password"
                      autoComplete="off"
                      value={tokenValue}
                      onChange={(event) => setTokenValue(event.target.value)}
                      placeholder={
                        tokenProvider === "GITHUB"
                          ? "github_pat_… or ghp_…"
                          : "Paste token — never stored in plaintext"
                      }
                      className="font-mono"
                    />
                  </SettingsField>
                  <div className="flex justify-end">
                    <Button
                      type="submit"
                      disabled={addToken.isPending}
                      className="h-9 rounded-lg bg-[#171717] px-3 text-sm text-white hover:bg-[#303030]"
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
              </SettingsCard>

              {tokenProvider === "GITHUB" ? (
                <details className="rounded-xl border border-[#E2E0DC] bg-white px-6 py-4">
                  <summary className="cursor-pointer text-sm font-medium text-[#171717]">
                    How to create a GitHub PAT
                  </summary>
                  <div className="mt-3 border-t border-[#E2E0DC] pt-3">
                    <GithubTokenGuide variant="full" />
                  </div>
                </details>
              ) : null}

              <SettingsCard title="Saved tokens">
                {tokensLoading ? (
                  <div className="space-y-3">
                    <Skeleton className="h-10 w-full" />
                    <Skeleton className="h-10 w-full" />
                  </div>
                ) : !tokens?.length ? (
                  <p className="text-sm text-[#737373]">
                    No tokens yet. Add a GitHub personal access token so write
                    actions — issues, PR reviews, draft releases — work
                    reliably.
                  </p>
                ) : (
                  <ul className="divide-y divide-[#F0EFED]">
                    {tokens.map((token) => (
                      <li
                        key={token.id}
                        className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-[#171717]">
                            {token.name}
                          </p>
                          <p className="mt-0.5 text-[12px] text-[#737373]">
                            {providerLabel(token.provider)} · ••••
                            {token.lastFour} ·{" "}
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
                          className="text-[#737373] hover:bg-[#F0EFED] hover:text-[#cf4500]"
                          aria-label={`Delete ${token.name}`}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </SettingsCard>
            </div>
          ) : null}

          {activeTab === "project" ? (
            <div className="space-y-6" role="tabpanel">
              {!project ? (
                <SettingsCard>
                  <p className="text-sm text-[#737373]">
                    Open a project from Projects to manage workspace actions.
                  </p>
                </SettingsCard>
              ) : (
                <SettingsCard
                  title="Danger zone"
                  description={`Irreversible actions for ${project.name}. Switch projects from the Projects page to manage a different workspace.`}
                >
                  <div className="flex flex-col gap-4 rounded-lg border border-[#cf4500]/30 bg-[#cf4500]/5 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#171717]">
                        Delete this project
                      </p>
                      <p className="mt-0.5 text-sm text-[#737373]">
                        Soft-deletes the project and hides its meetings,
                        commits, and Q&amp;A. Only owners can delete.
                      </p>
                    </div>
                    {isOwner ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={deleteProject.isPending}
                        onClick={() => setDeleteOpen(true)}
                        className="h-9 shrink-0 rounded-lg border-[#cf4500] text-[#cf4500] hover:bg-[#cf4500]/10 hover:text-[#cf4500]"
                      >
                        <Trash2 className="size-4" />
                        Delete project
                      </Button>
                    ) : (
                      <p className="shrink-0 text-sm text-[#737373]">
                        Ask an owner to delete this project.
                      </p>
                    )}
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
                </SettingsCard>
              )}
            </div>
          ) : null}
        </div>
      </div>

      <BuyCreditsDialog open={buyOpen} onOpenChange={setBuyOpen} />
    </div>
  );
}
