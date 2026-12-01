"use client";

import { useMemo } from "react";
import {
  AlertTriangle,
  ExternalLink,
  Layers,
  Network,
  RefreshCw,
  Shield,
} from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";
import { PlanFeatureGate } from "@/components/plan-feature-gate";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { ProcessingWaitHint } from "@/components/processing-wait-hint";
import useProjects from "@/hooks/use-projects";
import { usePlanEntitlements } from "@/hooks/use-plan-entitlements";
import { api } from "@/trpc/react";
import { requiredPlanForFeature } from "@/lib/plans";
import { cn } from "@/lib/utils";

function SeverityBadge({
  severity,
}: {
  severity: "low" | "medium" | "high";
}) {
  const styles =
    severity === "high"
      ? "bg-red-500/10 text-red-700 ring-red-500/20"
      : severity === "medium"
        ? "bg-amber-500/10 text-amber-700 ring-amber-500/20"
        : "bg-emerald-500/10 text-emerald-700 ring-emerald-500/20";
  return (
    <span
      className={cn(
        "inline-flex rounded-md px-2 py-0.5 text-xs font-medium capitalize ring-1 ring-inset",
        styles,
      )}
    >
      {severity}
    </span>
  );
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
  const depthLabel = useMemo(() => {
    if (entitlements.architecture === true) return "Full";
    if (entitlements.architecture === "limited") return "Limited";
    return null;
  }, [entitlements.architecture]);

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
              className="rounded-[20px]"
            >
              <RefreshCw
                className={cn(
                  "size-4",
                  generate.isPending && "animate-spin",
                )}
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
            <p className="text-xs text-[#696969]">
              Plan depth:{" "}
              <span className="font-medium text-[#141413]">{depthLabel}</span>
              {entitlements.architecture === "limited"
                ? " · Upgrade to Plus for deeper deps, testing, and infra notes"
                : null}
            </p>
          ) : null}

          {query.data?.stale ? (
            <p className="rounded-xl border border-[#d1cdc7] bg-[#fff8f4] px-4 py-3 text-sm text-[#6b3d26]">
              The repo was re-indexed after this analysis. Refresh to update it.
            </p>
          ) : null}

          {generate.isPending ? (
            <div className="space-y-3 rounded-2xl border border-[#d1cdc7] bg-white p-5">
              <Skeleton className="h-5 w-48" />
              <Skeleton className="h-24 w-full" />
              <ProcessingWaitHint
                active
                upgradeAfterMs={10_000}
                label="Analyzing architecture"
              />
            </div>
          ) : query.isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-28 w-full rounded-2xl" />
              <Skeleton className="h-40 w-full rounded-2xl" />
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
            <div className="space-y-6">
              <section className="rounded-2xl border border-[#d1cdc7] bg-white p-5">
                <h2 className="font-display text-lg tracking-[-0.02em] text-[#141413]">
                  Summary
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-[#696969]">
                  {architecture.summary}
                </p>
                {architecture.stack?.length ? (
                  <div className="mt-4 flex flex-wrap gap-2">
                    {architecture.stack.map((item) => (
                      <span
                        key={item}
                        className="rounded-md bg-[#f3f0ee] px-2 py-1 text-xs font-medium text-[#141413]"
                      >
                        {item}
                      </span>
                    ))}
                  </div>
                ) : null}
              </section>

              <section className="space-y-3">
                <h2 className="font-display text-lg tracking-[-0.02em] text-[#141413]">
                  Modules
                </h2>
                <div className="grid gap-3 md:grid-cols-2">
                  {architecture.modules.map((mod) => (
                    <article
                      key={mod.name}
                      className="rounded-2xl border border-[#d1cdc7] bg-white p-4"
                    >
                      <h3 className="text-sm font-semibold text-[#141413]">
                        {mod.name}
                      </h3>
                      <p className="mt-1 text-sm text-[#696969]">{mod.role}</p>
                      {mod.keyFiles?.length ? (
                        <ul className="mt-3 space-y-1">
                          {mod.keyFiles.map((file) => (
                            <li
                              key={file}
                              className="truncate font-mono text-[11px] text-[#696969]"
                              title={file}
                            >
                              {file}
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </article>
                  ))}
                </div>
              </section>

              {architecture.dependencies?.length ? (
                <section className="space-y-3">
                  <h2 className="font-display text-lg tracking-[-0.02em] text-[#141413]">
                    Dependencies
                  </h2>
                  <ul className="divide-y divide-[#e6e2dc] overflow-hidden rounded-2xl border border-[#d1cdc7] bg-white">
                    {architecture.dependencies.map((dep, index) => (
                      <li
                        key={`${dep.from}-${dep.to}-${index}`}
                        className="px-4 py-3 text-sm"
                      >
                        <p className="font-medium text-[#141413]">
                          {dep.from}{" "}
                          <span className="font-normal text-[#696969]">→</span>{" "}
                          {dep.to}
                        </p>
                        {dep.note ? (
                          <p className="mt-0.5 text-[#696969]">{dep.note}</p>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              <div className="grid gap-4 lg:grid-cols-2">
                <section className="rounded-2xl border border-[#d1cdc7] bg-white p-5">
                  <div className="flex items-center gap-2">
                    <Shield className="size-4 text-[#696969]" />
                    <h2 className="font-display text-lg tracking-[-0.02em] text-[#141413]">
                      Auth
                    </h2>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-[#696969]">
                    {architecture.auth || "Not identified"}
                  </p>
                </section>
                <section className="rounded-2xl border border-[#d1cdc7] bg-white p-5">
                  <h2 className="font-display text-lg tracking-[-0.02em] text-[#141413]">
                    Data
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-[#696969]">
                    {architecture.data || "Not identified"}
                  </p>
                </section>
              </div>

              {architecture.apis?.length ? (
                <section className="rounded-2xl border border-[#d1cdc7] bg-white p-5">
                  <h2 className="font-display text-lg tracking-[-0.02em] text-[#141413]">
                    APIs
                  </h2>
                  <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-[#696969]">
                    {architecture.apis.map((apiName) => (
                      <li key={apiName}>{apiName}</li>
                    ))}
                  </ul>
                </section>
              ) : null}

              {architecture.risks?.length ? (
                <section className="space-y-3">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="size-4 text-[#cf4500]" />
                    <h2 className="font-display text-lg tracking-[-0.02em] text-[#141413]">
                      Risk areas
                    </h2>
                  </div>
                  <ul className="divide-y divide-[#e6e2dc] overflow-hidden rounded-2xl border border-[#d1cdc7] bg-white">
                    {architecture.risks.map((risk, index) => {
                      const canOpenIssue =
                        risk.severity === "high" || risk.severity === "medium";
                      const linked = Boolean(risk.githubIssueUrl);
                      return (
                        <li
                          key={`${risk.area}-${index}`}
                          className="flex flex-wrap items-start justify-between gap-3 px-4 py-3"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="text-sm font-medium text-[#141413]">
                                {risk.area}
                              </p>
                              <SeverityBadge severity={risk.severity} />
                            </div>
                            <p className="mt-0.5 text-sm text-[#696969]">
                              {risk.why}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            {linked ? (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                asChild
                              >
                                <a
                                  href={risk.githubIssueUrl!}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  <ExternalLink className="size-3.5" />
                                  #{risk.githubIssueNumber}
                                </a>
                              </Button>
                            ) : canOpenIssue ? (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={
                                  openRiskIssue.isPending || !projectId
                                }
                                onClick={() =>
                                  openRiskIssue.mutate({
                                    projectId: projectId!,
                                    riskIndex: index,
                                  })
                                }
                              >
                                <AlertTriangle className="size-3.5 text-[#cf4500]" />
                                Open issue
                              </Button>
                            ) : null}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ) : null}

              {(architecture.testing || architecture.infra) &&
              entitlements.architecture === true ? (
                <div className="grid gap-4 lg:grid-cols-2">
                  {architecture.testing ? (
                    <section className="rounded-2xl border border-[#d1cdc7] bg-white p-5">
                      <h2 className="font-display text-lg tracking-[-0.02em] text-[#141413]">
                        Testing
                      </h2>
                      <p className="mt-2 text-sm leading-relaxed text-[#696969]">
                        {architecture.testing}
                      </p>
                    </section>
                  ) : null}
                  {architecture.infra ? (
                    <section className="rounded-2xl border border-[#d1cdc7] bg-white p-5">
                      <h2 className="font-display text-lg tracking-[-0.02em] text-[#141413]">
                        Infrastructure
                      </h2>
                      <p className="mt-2 text-sm leading-relaxed text-[#696969]">
                        {architecture.infra}
                      </p>
                    </section>
                  ) : null}
                </div>
              ) : null}
            </div>
          )}
        </>
      )}
    </div>
  );
}
