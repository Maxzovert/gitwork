"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import type { PlanTier } from "@prisma/client";

import {
  type BillingCurrency,
  type PlanBillingInterval,
} from "@/lib/billing-currency";
import {
  getPlanColumns,
  getPlanTableRows,
  PLAN_TABLE_PREVIEW_FEATURES,
  planCardHighlights,
} from "@/lib/plan-comparison";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import PixelCard from "@/components/ui/pixel-card";

const PREVIEW_FEATURES = new Set<string>(PLAN_TABLE_PREVIEW_FEATURES);

type PlanComparisonTableProps = {
  /** Highlight the viewer's current plan */
  currentPlan?: PlanTier | string | null;
  /** Public landing uses sign-up CTAs; credits uses upgrade handlers */
  variant?: "public" | "credits";
  className?: string;
  onSelectPlan?: (
    plan: Exclude<PlanTier, "FREE">,
    interval: PlanBillingInterval,
  ) => void;
  /** Dense matrix — use on wide pages, not in narrow dialogs */
  compact?: boolean;
  /** Card grid for dialogs / narrow widths */
  layout?: "table" | "cards";
  selecting?: boolean;
  /** Overrides the default USD prices (from profile country). */
  currency?: BillingCurrency;
  /** Monthly is 30 days. Yearly is 365 days. */
  interval?: PlanBillingInterval;
  onIntervalChange?: (interval: PlanBillingInterval) => void;
  /** Landing cards: show the six most relevant features, then expand the rest. */
  preview?: boolean;
};

function PopularBadge({ onDark }: { onDark: boolean }) {
  return (
    <span
      className={cn(
        "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold tracking-[0.08em] uppercase",
        onDark ? "bg-[#f3f0ee] text-[#141413]" : "bg-[#141413] text-[#f3f0ee]",
      )}
    >
      Popular
    </span>
  );
}

function BillingIntervalToggle({
  interval,
  onChange,
}: {
  interval: PlanBillingInterval;
  onChange: (interval: PlanBillingInterval) => void;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3">
      <div className="inline-flex rounded-full border border-[#d1cdc7] bg-[#f3f0ee] p-1 text-sm">
        {(
          [
            { id: "month" as const, label: "Monthly" },
            { id: "year" as const, label: "Annual" },
          ] as const
        ).map((option) => (
          <button
            key={option.id}
            type="button"
            onClick={() => onChange(option.id)}
            className={cn(
              "rounded-full px-3 py-1.5 font-medium tracking-[-0.02em] transition-colors",
              interval === option.id
                ? "bg-[#141413] text-[#f3f0ee]"
                : "text-[#696969] hover:text-[#141413]",
            )}
          >
            {option.label}
          </button>
        ))}
      </div>
      <p className="text-xs text-[#696969]">
        {interval === "year"
          ? "Billed once for 365 days. Includes 12 monthly credit allotments."
          : "Billed once for 30 days. Does not renew automatically."}
      </p>
    </div>
  );
}

function normalizePlan(plan?: PlanTier | string | null): PlanTier | null {
  if (typeof plan !== "string") return null;
  return plan.toUpperCase() as PlanTier;
}

export function PlanComparisonTable({
  currentPlan,
  variant = "public",
  className,
  onSelectPlan,
  compact = false,
  layout = "table",
  selecting = false,
  currency,
  interval: intervalProp,
  onIntervalChange,
  preview = false,
}: PlanComparisonTableProps) {
  const normalized = normalizePlan(currentPlan);
  const [internalInterval, setInternalInterval] =
    useState<PlanBillingInterval>("month");
  const [featuresExpanded, setFeaturesExpanded] = useState(false);
  const interval = intervalProp ?? internalInterval;
  const setInterval = (next: PlanBillingInterval) => {
    onIntervalChange?.(next);
    if (intervalProp === undefined) setInternalInterval(next);
  };
  const columns = getPlanColumns(currency ?? "usd", interval);
  const rows = getPlanTableRows(interval);
  const hiddenFeatureCount = rows.filter(
    (row) => !PREVIEW_FEATURES.has(row.feature),
  ).length;
  const canPreview = preview && hiddenFeatureCount > 0;
  const visibleRows =
    canPreview && !featuresExpanded
      ? rows.filter((row) => PREVIEW_FEATURES.has(row.feature))
      : rows;

  if (layout === "cards") {
    return (
      <div className={cn("w-full", className)}>
        <BillingIntervalToggle interval={interval} onChange={setInterval} />
        <div
          data-plan-grid={preview ? "" : undefined}
          className={cn("grid gap-4 sm:grid-cols-3", preview && "lg:gap-5")}
        >
          {columns.map((col) => {
            const isCurrent = normalized === col.id;
            const highlights = planCardHighlights(col.id, interval);
            const muted = col.highlight ? "text-[#d1cdc7]" : "text-[#696969]";
            return (
              <div
                key={col.id}
                data-plan-card={preview ? col.id : undefined}
                className="h-full"
              >
                <PixelCard
                  colors={
                    col.highlight
                      ? ["#ffd4c2", "#f37338", "#f3f0ee"]
                      : ["#18181b", "#52525b", "#a1a1aa"]
                  }
                  glowColor={col.highlight ? "#f37338" : "#71717a"}
                  shape="square"
                  origin="center"
                  gap={5}
                  pixelSize={2}
                  speed={35}
                  revealDuration={600}
                  spotlight={0.5}
                  glow={0.5}
                  opacity={0.35}
                  fade={0.7}
                  trigger="hover"
                  radius={preview ? 28 : 16}
                  clickPulse
                  intro
                  theme={col.highlight ? "dark" : "light"}
                  className={cn(
                    "!h-full !w-full !place-items-stretch",
                    col.highlight && "!bg-[#141413] !bg-none",
                  )}
                >
              <div
                className={cn(
                  "flex h-full w-full flex-col text-left select-text",
                  preview ? "p-6 sm:p-7" : "p-4",
                  col.highlight ? "text-[#f3f0ee]" : "text-[#141413]",
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <p
                    className={cn(
                      "inline-flex flex-wrap items-center gap-2 font-semibold tracking-[-0.02em]",
                      preview ? "text-base" : "text-sm",
                    )}
                  >
                    {col.label}
                    {col.popular ? <PopularBadge onDark={col.highlight} /> : null}
                  </p>
                  {isCurrent ? (
                    <span
                      className={cn(
                        "shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold tracking-wide uppercase",
                        col.highlight
                          ? "bg-[#f3f0ee]/15 text-[#f3f0ee]"
                          : "bg-[#141413] text-[#f3f0ee]",
                      )}
                    >
                      Current
                    </span>
                  ) : null}
                </div>
                <p
                  className={cn(
                    "font-display tracking-[-0.03em]",
                    preview
                      ? "mt-3 text-[40px] leading-none"
                      : "mt-2 text-2xl",
                  )}
                >
                  {col.priceLabel}
                  {!preview && col.cadence ? (
                    <span className={cn("ml-1 text-xs font-normal", muted)}>
                      {col.cadence}
                    </span>
                  ) : null}
                </p>
                {preview && col.cadence ? (
                  <p className={cn("mt-2 text-sm", muted)}>{col.cadence}</p>
                ) : null}
                <p className={cn(preview ? "mt-2 text-sm" : "mt-1 text-xs", muted)}>
                  {col.tagline}
                </p>
                {preview ? (
                  <ul
                    className={cn(
                      "mt-6 flex-1 border-t",
                      col.highlight ? "border-white/15" : "border-[#e6e2dc]",
                    )}
                  >
                    {visibleRows.map((row) => (
                      <li
                        key={row.feature}
                        className={cn(
                          "flex items-baseline justify-between gap-4 border-b py-2.5 text-sm",
                          col.highlight ? "border-white/15" : "border-[#e6e2dc]",
                        )}
                      >
                        <span className={cn("shrink-0", muted)}>{row.feature}</span>
                        <span className="text-right font-medium tracking-[-0.02em]">
                          {row.values[col.id]}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <ul
                    className={cn(
                      "mt-4 flex-1 space-y-2 text-xs leading-snug",
                      col.highlight ? "text-[#f3f0ee]/90" : "text-[#696969]",
                    )}
                  >
                    {highlights.map((line) => (
                      <li key={line} className="flex gap-2">
                        <span
                          className={cn(
                            "mt-1.5 size-1 shrink-0 rounded-full",
                            col.highlight ? "bg-[#f37338]" : "bg-[#cf4500]",
                          )}
                          aria-hidden
                        />
                        <span>{line}</span>
                      </li>
                    ))}
                  </ul>
                )}
                <div className={preview ? "mt-6" : "mt-5"}>
                  {variant === "public" ? (
                    <Link
                      href={col.ctaHref}
                      className={cn(
                        "inline-flex w-full items-center justify-center border font-medium tracking-[-0.02em] transition-colors",
                        preview
                          ? "rounded-[20px] px-6 py-1.5 text-base"
                          : "rounded-xl px-3 py-2 text-sm",
                        col.highlight
                          ? "border-[#f3f0ee] bg-[#f3f0ee] text-[#141413] hover:bg-white"
                          : preview
                            ? "border-[#141413] bg-[#141413] text-[#f3f0ee] hover:bg-[#2a2928]"
                            : "border-[#d1cdc7] bg-[#f3f0ee] text-[#141413] hover:bg-white",
                      )}
                    >
                      {col.ctaLabel}
                    </Link>
                  ) : col.id === "FREE" ? (
                    <p
                      className={cn(
                        "py-2 text-center text-xs",
                        col.highlight ? "text-[#d1cdc7]" : "text-[#696969]",
                      )}
                    >
                      {isCurrent ? "Your current plan" : "Included free"}
                    </p>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      disabled={(isCurrent && interval === "month") || selecting}
                      className={cn(
                        "w-full",
                        col.highlight &&
                          "border-[#f3f0ee] bg-[#f3f0ee] text-[#141413] hover:bg-white",
                      )}
                      variant={col.highlight ? "default" : "outline"}
                      onClick={() =>
                        onSelectPlan?.(
                          col.id as Exclude<PlanTier, "FREE">,
                          interval,
                        )
                      }
                    >
                      {isCurrent && interval === "month"
                        ? "Current"
                        : selecting
                          ? "Redirecting…"
                          : interval === "year"
                            ? `Buy ${col.label} yearly`
                            : `Upgrade to ${col.label}`}
                    </Button>
                  )}
                </div>
              </div>
                </PixelCard>
              </div>
            );
          })}
        </div>
        {canPreview ? (
          <div className="mt-4 flex justify-center">
            <button
              type="button"
              aria-expanded={featuresExpanded}
              aria-label={
                featuresExpanded
                  ? "Show fewer features"
                  : `Show ${hiddenFeatureCount} more features`
              }
              onClick={() => setFeaturesExpanded((open) => !open)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#d1cdc7] bg-white px-4 py-2 text-sm font-medium tracking-[-0.02em] text-[#141413] transition-colors hover:bg-[#f3f0ee]"
            >
              {featuresExpanded ? "Show less" : "More"}
              <ChevronDown
                className={cn(
                  "size-4 transition-transform",
                  featuresExpanded && "rotate-180",
                )}
                aria-hidden
              />
            </button>
          </div>
        ) : null}
        <p className="mt-3 text-xs text-[#696969]">
          {preview
            ? "Plans unlock features and allotments. A month lasts 30 days and a year lasts 365 days. Neither renews automatically. AI credits meter processing. Projects and saved answers stay when the balance hits zero."
            : "Feature limits and AI credits are separate. Zero credits stops new AI work. Projects and saved answers stay."}
        </p>
      </div>
    );
  }

  return (
    <div className={cn("w-full", className)}>
      <BillingIntervalToggle interval={interval} onChange={setInterval} />
      <div className="overflow-x-auto rounded-2xl border border-[#d1cdc7] bg-white">
        <table className="w-full min-w-[640px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-[#d1cdc7] bg-[#f3f0ee]">
              <th
                scope="col"
                className={cn(
                  "px-3 font-medium text-[#696969] sm:px-4",
                  compact ? "py-3" : "py-4",
                )}
              >
                Feature
              </th>
              {columns.map((col) => {
                const isCurrent = normalized === col.id;
                return (
                  <th
                    key={col.id}
                    scope="col"
                    className={cn(
                      "px-3 font-medium sm:px-4",
                      compact ? "py-3" : "py-4",
                      col.highlight
                        ? "bg-[#141413] text-[#f3f0ee]"
                        : "text-[#141413]",
                    )}
                  >
                    <div className="flex flex-col gap-1">
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span>{col.label}</span>
                        {col.popular ? <PopularBadge onDark={col.highlight} /> : null}
                        {isCurrent ? (
                          <span
                            className={cn(
                              "rounded px-1.5 py-0.5 text-[10px] font-semibold tracking-wide uppercase",
                              col.highlight
                                ? "bg-[#f3f0ee]/15 text-[#f3f0ee]"
                                : "bg-[#141413] text-[#f3f0ee]",
                            )}
                          >
                            Current
                          </span>
                        ) : null}
                      </span>
                      <span
                        className={cn(
                          "text-base leading-tight font-semibold tracking-[-0.02em]",
                          col.highlight ? "text-[#f3f0ee]" : "text-[#141413]",
                        )}
                      >
                        {col.priceLabel}
                        {col.cadence ? (
                          <span
                            className={cn(
                              "mt-0.5 block text-xs font-normal",
                              col.highlight
                                ? "text-[#d1cdc7]"
                                : "text-[#696969]",
                            )}
                          >
                            {col.cadence}
                          </span>
                        ) : null}
                      </span>
                      {!compact ? (
                        <span
                          className={cn(
                            "text-xs font-normal",
                            col.highlight ? "text-[#d1cdc7]" : "text-[#696969]",
                          )}
                        >
                          {col.tagline}
                        </span>
                      ) : null}
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row) => (
              <tr
                key={row.feature}
                className="border-b border-[#e6e2dc] last:border-b-0"
              >
                <th
                  scope="row"
                  className="bg-[#faf8f6] px-3 py-2.5 text-left text-xs font-medium text-[#141413] sm:px-4 sm:text-sm"
                >
                  {row.feature}
                </th>
                {columns.map((col) => (
                  <td
                    key={col.id}
                    className={cn(
                      "px-3 py-2.5 text-xs text-[#141413] sm:px-4 sm:text-sm",
                      col.highlight && "bg-[#faf8f6]",
                    )}
                  >
                    {row.values[col.id]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          {variant === "public" || onSelectPlan ? (
            <tfoot>
              <tr className="border-t border-[#d1cdc7]">
                <td className="bg-[#faf8f6] px-3 py-4 sm:px-4" />
                {columns.map((col) => (
                  <td key={col.id} className="px-3 py-4 sm:px-4">
                    {variant === "public" ? (
                      <Link
                        href={col.ctaHref}
                        className={cn(
                          "inline-flex w-full items-center justify-center rounded-xl border px-3 py-2 text-sm font-medium tracking-[-0.02em] transition-colors",
                          col.highlight
                            ? "border-[#141413] bg-[#141413] text-[#f3f0ee] hover:bg-[#2a2928]"
                            : "border-[#d1cdc7] bg-white text-[#141413] hover:bg-[#f3f0ee]",
                        )}
                      >
                        {col.ctaLabel}
                      </Link>
                    ) : col.id === "FREE" ? (
                      <span className="block text-center text-xs text-[#696969]">
                        Included
                      </span>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        variant={col.highlight ? "default" : "outline"}
                        className="w-full"
                        disabled={
                          (normalized === col.id && interval === "month") ||
                          selecting
                        }
                        onClick={() =>
                          onSelectPlan?.(
                            col.id as Exclude<PlanTier, "FREE">,
                            interval,
                          )
                        }
                      >
                        {normalized === col.id && interval === "month"
                          ? "Current"
                          : interval === "year"
                            ? `Buy ${col.label} yearly`
                            : `Upgrade to ${col.label}`}
                      </Button>
                    )}
                  </td>
                ))}
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
      {canPreview ? (
        <div className="mt-3 flex justify-center">
          <button
            type="button"
            aria-expanded={featuresExpanded}
            aria-label={
              featuresExpanded
                ? "Show fewer features"
                : `Show ${hiddenFeatureCount} more features`
            }
            onClick={() => setFeaturesExpanded((open) => !open)}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#d1cdc7] bg-white px-4 py-2 text-sm font-medium tracking-[-0.02em] text-[#141413] transition-colors hover:bg-[#f3f0ee]"
          >
            {featuresExpanded ? "Show less" : "More"}
            <ChevronDown
              className={cn(
                "size-4 transition-transform",
                featuresExpanded && "rotate-180",
              )}
              aria-hidden
            />
          </button>
        </div>
      ) : null}
      <p className="mt-2 text-xs text-[#696969]">
        Plans unlock features and allotments. A month lasts 30 days and a year
        lasts 365 days. Neither renews automatically. AI credits meter
        processing. Projects and saved answers stay when the balance hits
        zero.
      </p>
    </div>
  );
}
