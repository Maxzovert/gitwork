"use client";

import { useMemo, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  Boxes,
  ChevronRight,
  Database,
  ExternalLink,
  FileCode2,
  FolderGit2,
  Layers,
  Network,
  RefreshCw,
  Server,
  Shield,
  TestTube2,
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
import { ProcessingWaitHint } from "@/components/processing-wait-hint";
import useProjects from "@/hooks/use-projects";
import { usePlanEntitlements } from "@/hooks/use-plan-entitlements";
import { api } from "@/trpc/react";
import { requiredPlanForFeature } from "@/lib/plans";
import { cn } from "@/lib/utils";

function SeverityBadge({ severity }: { severity: "low" | "medium" | "high" }) {
  const styles =
    severity === "high"
      ? "bg-signal/10 text-signal ring-signal/20"
      : severity === "medium"
        ? "bg-arc/15 text-clay ring-arc/30"
        : "bg-emerald-500/10 text-emerald-700 ring-emerald-500/20";
  return (
    <span
      className={cn(
        "inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ring-1 ring-inset",
        styles,
      )}
    >
      {severity}
    </span>
  );
}

function SectionTitle({
  icon: Icon,
  children,
}: {
  icon: typeof Layers;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="border-dust bg-ghost/50 text-ink flex size-8 shrink-0 items-center justify-center rounded-lg border">
        <Icon className="size-4" aria-hidden />
      </span>
      <h2 className="font-display text-ink text-lg tracking-[-0.02em]">
        {children}
      </h2>
    </div>
  );
}

function Card({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "border-dust rounded-2xl border bg-white p-5 shadow-[0_1px_2px_rgba(20,20,19,0.03)]",
        className,
      )}
    >
      {children}
    </div>
  );
}

type ArchitectureExplain =
  | {
      kind: "module";
      name: string;
      role: string;
      keyFiles: string[];
    }
  | {
      kind: "dependency";
      from: string;
      to: string;
      note: string;
    };

function Term({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <p className="text-ink text-xs font-semibold tracking-[0.06em] uppercase">
        {label}
      </p>
      <div className="text-slate text-sm leading-relaxed">{children}</div>
    </div>
  );
}

function moduleIcon(name: string) {
  const key = name.toLowerCase();
  if (key.includes("auth") || key.includes("security")) return Shield;
  if (key.includes("data") || key.includes("db") || key.includes("prisma"))
    return Database;
  if (key.includes("api") || key.includes("webhook") || key.includes("server"))
    return Server;
  if (key.includes("test")) return TestTube2;
  if (key.includes("dash") || key.includes("ui") || key.includes("app"))
    return Boxes;
  return FolderGit2;
}

export default function ArchitecturePage() {
  const { project, projectId } = useProjects();
  const { entitlements, allows, isFetched } = usePlanEntitlements();
  const architectureAllowed = allows(entitlements.architecture);
  const utils = api.useUtils();

  const query = api.project.getArchitecture.useQuery(
    { projectId: projectId ?? "" },
    { enabled: Boolean(projectId) && architectureAllowed },
  );

  const generate = api.project.generateArchitecture.useMutation({
    onSuccess: async () => {
      toast.success("Architecture analysis ready");
      await utils.project.getArchitecture.invalidate({
        projectId: projectId ?? "",
      });
      void utils.settings.getCredits.invalidate();
    },
    onError: (error) => {
      toast.error(error.message || "Failed to generate architecture analysis");
    },
  });

  const openRiskIssue =
    api.project.createGithubIssueFromArchitectureRisk.useMutation({
      onSuccess: (data) => {
        void utils.project.getArchitecture.invalidate({
          projectId: projectId ?? "",
        });
        if (data.alreadyCreated) {
          toast.message(`Issue #${data.number} already linked`);
        } else {
          toast.success(`Opened GitHub issue #${data.number}`, {
            action: {
              label: "View",
              onClick: () =>
                window.open(data.url, "_blank", "noopener,noreferrer"),
            },
          });
        }
      },
      onError: (error) =>
        toast.error(error.message || "Failed to create GitHub issue"),
    });

  const architecture = query.data?.architecture;
  const [explain, setExplain] = useState<ArchitectureExplain | null>(null);
  const depthLabel = useMemo(() => {
    if (entitlements.architecture === true) return "Full";
    if (entitlements.architecture === "limited") return "Limited";
    return null;
  }, [entitlements.architecture]);

  const apiColumns = useMemo(() => {
    const apis = architecture?.apis ?? [];
    const mid = Math.ceil(apis.length / 2);
    return [apis.slice(0, mid), apis.slice(mid)] as const;
  }, [architecture?.apis]);

  if (!projectId || !project) {
    return (
      <EmptyState
        icon={Network}
        title="Select a project"
        description="Choose a project from Projects to analyze its architecture."
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Architecture"
        description="Map modules, dependencies, auth, APIs, and risk areas from indexed code."
        actions={
          architectureAllowed ? (
            <Button
              type="button"
              disabled={generate.isPending}
              onClick={() => generate.mutate({ projectId })}
              className="rounded-xl"
            >
              <RefreshCw
                className={cn("size-4", generate.isPending && "animate-spin")}
              />
              {architecture ? "Refresh analysis" : "Generate analysis"}
            </Button>
          ) : null
        }
      />

      {isFetched && !architectureAllowed ? (
        <PlanFeatureGate
          icon={Network}
          title="Architecture analysis needs Pro"
          description="Unlock a Project Brain view of modules, dependencies, auth, APIs, and risk areas. Upgrade to generate architecture analysis."
          requiredPlan={requiredPlanForFeature("architecture")}
          ctaLabel="Upgrade for architecture"
        />
      ) : (
        <>
          {depthLabel ? (
            <p className="text-slate text-xs">
              Plan depth:{" "}
              <span className="text-ink font-medium">{depthLabel}</span>
              {entitlements.architecture === "limited"
                ? " · Upgrade to Plus for deeper deps, testing, and infra notes"
                : null}
            </p>
          ) : null}

          {query.data?.stale ? (
            <p className="border-dust rounded-xl border bg-[#fff8f4] px-4 py-3 text-sm text-[#6b3d26]">
              The repo was re-indexed after this analysis. Refresh to update it.
            </p>
          ) : null}

          {generate.isPending ? (
            <Card className="space-y-3">
              <Skeleton className="h-5 w-48" />
              <Skeleton className="h-24 w-full" />
              <ProcessingWaitHint
                active
                upgradeAfterMs={10_000}
                label="Analyzing architecture"
              />
            </Card>
          ) : query.isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-28 w-full rounded-2xl" />
              <Skeleton className="h-40 w-full rounded-2xl" />
              <Skeleton className="h-32 w-full rounded-2xl" />
            </div>
          ) : !architecture ? (
            <EmptyState
              icon={Layers}
              title="Generate architecture analysis"
              description="Uses indexed file summaries to map modules, coupling, and risk areas."
              action={
                <Button
                  type="button"
                  onClick={() => generate.mutate({ projectId })}
                  disabled={generate.isPending}
                >
                  Generate analysis
                </Button>
              }
            />
          ) : (
            <div className="space-y-8">
              <section className="space-y-3">
                <SectionTitle icon={Layers}>Summary</SectionTitle>
                <Card>
                  <p className="text-slate text-sm leading-relaxed">
                    {architecture.summary}
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {architecture.stack?.length ? (
                      architecture.stack.map((item) => (
                        <span
                          key={item}
                          className="border-dust bg-ghost/70 text-ink rounded-full border px-3 py-1 text-xs font-medium"
                        >
                          {item}
                        </span>
                      ))
                    ) : (
                      <span className="text-slate text-xs">
                        Stack badges were not inferred from the index.
                      </span>
                    )}
                  </div>
                </Card>
              </section>

              <section className="space-y-3">
                <SectionTitle icon={Boxes}>Modules</SectionTitle>
                {architecture.modules?.length ? (
                  <div className="grid gap-3 md:grid-cols-2">
                    {architecture.modules.map((mod) => {
                      const Icon = moduleIcon(mod.name);
                      return (
                        <article
                          key={mod.name}
                          className="group border-dust hover:border-ink/25 rounded-2xl border bg-white p-4 shadow-[0_1px_2px_rgba(20,20,19,0.03)] transition-colors"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex min-w-0 items-center gap-2.5">
                              <span className="border-dust bg-ghost/50 text-ink flex size-8 shrink-0 items-center justify-center rounded-lg border">
                                <Icon className="size-4" aria-hidden />
                              </span>
                              <h3 className="text-ink truncate text-sm font-semibold">
                                {mod.name}
                              </h3>
                            </div>
                            <button
                              type="button"
                              aria-label={`Explain ${mod.name}`}
                              className="text-slate hover:text-ink mt-0.5 shrink-0 rounded-md p-1 opacity-70 transition-opacity group-hover:opacity-100"
                              onClick={() =>
                                setExplain({
                                  kind: "module",
                                  name: mod.name,
                                  role: mod.role,
                                  keyFiles: mod.keyFiles ?? [],
                                })
                              }
                            >
                              <ChevronRight className="size-4" />
                            </button>
                          </div>
                          <p className="text-slate mt-2.5 text-sm leading-relaxed">
                            {mod.role}
                          </p>
                          {mod.keyFiles?.length ? (
                            <ul className="border-dust/80 mt-3 space-y-1.5 border-t pt-3">
                              {mod.keyFiles.map((file) => (
                                <li
                                  key={file}
                                  className="flex items-start gap-2"
                                  title={file}
                                >
                                  <FileCode2
                                    className="text-slate mt-0.5 size-3.5 shrink-0"
                                    aria-hidden
                                  />
                                  <span className="text-slate truncate font-mono text-[11px]">
                                    {file}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          ) : null}
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <Card>
                    <p className="text-slate text-sm">
                      No modules were identified. Re-index the repo, then
                      refresh analysis.
                    </p>
                  </Card>
                )}
              </section>

              <section className="space-y-3">
                <SectionTitle icon={Network}>Dependencies</SectionTitle>
                <p className="text-slate text-sm">
                  Each line is one module that uses another. Open the arrow
                  to read what the two names mean.
                </p>
                <Card className="divide-dust divide-y p-0">
                  {architecture.dependencies?.length ? (
                    architecture.dependencies.map((dep, index) => (
                      <div
                        key={`${dep.from}-${dep.to}-${index}`}
                        className="flex items-start gap-3 px-5 py-3.5"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-ink text-sm">
                            <span className="font-semibold">{dep.from}</span>
                            <span className="text-slate"> uses </span>
                            <span className="font-semibold">{dep.to}</span>
                          </p>
                          <p className="text-slate mt-1 text-sm leading-relaxed">
                            {dep.note ||
                              "Why they connect was not written in this analysis."}
                          </p>
                        </div>
                        <button
                          type="button"
                          aria-label={`Explain how ${dep.from} uses ${dep.to}`}
                          className="text-slate hover:text-ink mt-0.5 shrink-0 rounded-md p-1"
                          onClick={() =>
                            setExplain({
                              kind: "dependency",
                              from: dep.from,
                              to: dep.to,
                              note: dep.note,
                            })
                          }
                        >
                          <ChevronRight className="size-4" />
                        </button>
                      </div>
                    ))
                  ) : (
                    <p className="text-slate px-5 py-4 text-sm">
                      No module coupling was identified yet. Refresh after a
                      fuller index.
                    </p>
                  )}
                </Card>
              </section>

              <div className="grid gap-4 lg:grid-cols-2">
                <section className="space-y-3">
                  <SectionTitle icon={Shield}>Auth</SectionTitle>
                  <Card>
                    <p className="text-slate text-sm leading-relaxed">
                      {architecture.auth ||
                        "Authentication patterns were not clearly identified."}
                    </p>
                  </Card>
                </section>
                <section className="space-y-3">
                  <SectionTitle icon={Database}>Data</SectionTitle>
                  <Card>
                    <p className="text-slate text-sm leading-relaxed">
                      {architecture.data ||
                        "Data/storage details were not clearly identified."}
                    </p>
                  </Card>
                </section>
              </div>

              <section className="space-y-3">
                <SectionTitle icon={Server}>APIs</SectionTitle>
                <Card>
                  {architecture.apis?.length ? (
                    <div className="grid gap-x-8 gap-y-2 sm:grid-cols-2">
                      {apiColumns.map((column, columnIndex) => (
                        <ul key={columnIndex} className="space-y-2">
                          {column.map((apiName) => (
                            <li
                              key={apiName}
                              className="text-slate flex items-start gap-2 text-sm"
                            >
                              <span
                                className="bg-ink/40 mt-2 size-1.5 shrink-0 rounded-full"
                                aria-hidden
                              />
                              <span className="font-mono text-[13px] leading-relaxed">
                                {apiName}
                              </span>
                            </li>
                          ))}
                        </ul>
                      ))}
                    </div>
                  ) : (
                    <p className="text-slate text-sm">
                      No API routes were identified from the indexed files.
                    </p>
                  )}
                </Card>
              </section>

              <section className="space-y-3">
                <SectionTitle icon={AlertTriangle}>Risk areas</SectionTitle>
                <Card className="divide-dust divide-y p-0">
                  {architecture.risks?.length ? (
                    architecture.risks.map((risk, index) => {
                      const canOpenIssue =
                        risk.severity === "high" || risk.severity === "medium";
                      const linked = Boolean(risk.githubIssueUrl);
                      return (
                        <div
                          key={`${risk.area}-${index}`}
                          className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
                            <div className="flex w-full shrink-0 flex-wrap items-center gap-2 sm:w-44">
                              <p className="text-ink text-sm font-semibold">
                                {risk.area}
                              </p>
                              <SeverityBadge severity={risk.severity} />
                            </div>
                            <p className="text-slate min-w-0 flex-1 text-sm leading-relaxed">
                              {risk.why}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            {linked ? (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="rounded-xl"
                                asChild
                              >
                                <a
                                  href={risk.githubIssueUrl!}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  <ExternalLink className="size-3.5" />#
                                  {risk.githubIssueNumber}
                                </a>
                              </Button>
                            ) : canOpenIssue ? (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="rounded-xl"
                                disabled={openRiskIssue.isPending || !projectId}
                                onClick={() =>
                                  openRiskIssue.mutate({
                                    projectId: projectId!,
                                    riskIndex: index,
                                  })
                                }
                              >
                                <AlertTriangle className="text-signal size-3.5" />
                                Open issue
                              </Button>
                            ) : null}
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <p className="text-slate px-5 py-4 text-sm">
                      No risk hotspots were flagged in this analysis.
                    </p>
                  )}
                </Card>
              </section>

              {entitlements.architecture === true ||
              architecture.testing ||
              architecture.infra ? (
                <div className="grid gap-4 lg:grid-cols-2">
                  <section className="space-y-3">
                    <SectionTitle icon={TestTube2}>Testing</SectionTitle>
                    <Card>
                      <p className="text-slate text-sm leading-relaxed">
                        {architecture.testing ||
                          "Testing notes were not included for this plan depth."}
                      </p>
                    </Card>
                  </section>
                  <section className="space-y-3">
                    <SectionTitle icon={Server}>Infrastructure</SectionTitle>
                    <Card>
                      <p className="text-slate text-sm leading-relaxed">
                        {architecture.infra ||
                          "Infrastructure notes were not included for this plan depth."}
                      </p>
                    </Card>
                  </section>
                </div>
              ) : null}
            </div>
          )}
        </>
      )}

      <Dialog
        open={explain !== null}
        onOpenChange={(open) => {
          if (!open) setExplain(null);
        }}
      >
        <DialogContent className="max-h-[min(80vh,40rem)] overflow-y-auto">
          {explain?.kind === "module" ? (
            <>
              <DialogHeader>
                <DialogTitle>{explain.name}</DialogTitle>
                <DialogDescription>
                  What the terms on this module mean.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                <Term label="Module">
                  {explain.name} is one part of the repository, grouped by the
                  job it does.
                </Term>
                <Term label="Role">
                  {explain.role || "No role was written for this module."}
                </Term>
                <Term label="Key files">
                  {explain.keyFiles.length ? (
                    <ul className="space-y-1">
                      {explain.keyFiles.map((file) => (
                        <li key={file} className="font-mono text-[12px]">
                          {file}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    "No key files were listed."
                  )}
                </Term>
                <Term label="How it connects">
                  {(() => {
                    const links = (architecture?.dependencies ?? []).filter(
                      (dep) =>
                        dep.from === explain.name || dep.to === explain.name,
                    );
                    if (!links.length) {
                      return "This module is not listed in a dependency yet.";
                    }
                    return (
                      <ul className="space-y-2">
                        {links.map((dep, index) => (
                          <li key={`${dep.from}-${dep.to}-${index}`}>
                            <span className="text-ink font-medium">
                              {dep.from}
                            </span>{" "}
                            uses{" "}
                            <span className="text-ink font-medium">
                              {dep.to}
                            </span>
                            {dep.note ? `. ${dep.note}` : "."}
                          </li>
                        ))}
                      </ul>
                    );
                  })()}
                </Term>
              </div>
            </>
          ) : explain?.kind === "dependency" ? (
            <>
              <DialogHeader>
                <DialogTitle>
                  {explain.from} uses {explain.to}
                </DialogTitle>
                <DialogDescription>
                  What this dependency means.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                <Term label="Uses">
                  The first name is the module that needs the second.{" "}
                  {explain.from} calls into or is built on {explain.to}.
                </Term>
                <Term label={explain.from}>
                  The module that depends on the other one.
                </Term>
                <Term label={explain.to}>The module it relies on.</Term>
                <Term label="Why">
                  {explain.note ||
                    "The analysis did not add a reason for this link."}
                </Term>
              </div>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
