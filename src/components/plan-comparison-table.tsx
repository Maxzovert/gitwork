"use client";

import Link from "next/link";
import type { PlanTier } from "@prisma/client";

import type { BillingCurrency } from "@/lib/billing-currency";
import {
  getPlanColumns,
  PLAN_CARD_HIGHLIGHTS,
  PLAN_COLUMNS,
  PLAN_TABLE_ROWS,
} from "@/lib/plan-comparison";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

type PlanComparisonTableProps = {
  /** Highlight the viewer's current plan */
  currentPlan?: PlanTier | string | null;
  /** Public landing uses sign-up CTAs; credits uses upgrade handlers */
  variant?: "public" | "credits";
  className?: string;
  onSelectPlan?: (plan: Exclude<PlanTier, "FREE">) => void;
  /** Dense matrix — use on wide pages, not in narrow dialogs */
  compact?: boolean;
  /** Card grid for dialogs / narrow widths */
  layout?: "table" | "cards";
  selecting?: boolean;
  /** Overrides static PLAN_COLUMNS prices (from profile country). */
  currency?: BillingCurrency;
};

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
}: PlanComparisonTableProps) {
  const normalized = normalizePlan(currentPlan);
  const columns = currency ? getPlanColumns(currency) : PLAN_COLUMNS;

  if (layout === "cards") {
    return (
      <div className={cn("w-full", className)}>
        <div className="grid gap-3 sm:grid-cols-3">
          {columns.map((col) => {
            const isCurrent = normalized === col.id;
            const highlights = PLAN_CARD_HIGHLIGHTS[col.id];
            return (
              <div
                key={col.id}
                className={cn(
                  "flex flex-col rounded-2xl border p-4",
                  col.highlight
                    ? "border-[#141413] bg-[#141413] text-[#f3f0ee]"
                    : "border-[#d1cdc7] bg-white text-[#141413]",
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-semibold tracking-[-0.02em]">
                    {col.label}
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
                <p className="mt-2 font-display text-2xl tracking-[-0.03em]">
                  {col.priceLabel}
                  {col.cadence ? (
                    <span
                      className={cn(
                        "ml-1 text-xs font-normal",
                        col.highlight ? "text-[#d1cdc7]" : "text-[#696969]",
                      )}
                    >
                      {col.cadence}
                    </span>
                  ) : null}
                </p>
                <p
                  className={cn(
                    "mt-1 text-xs",
                    col.highlight ? "text-[#d1cdc7]" : "text-[#696969]",
                  )}
                >
                  {col.tagline}
                </p>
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
                <div className="mt-5">
                  {variant === "public" ? (
                    <Link
                      href={col.ctaHref}
                      className={cn(
                        "inline-flex w-full items-center justify-center rounded-xl border px-3 py-2 text-sm font-medium tracking-[-0.02em] transition-colors",
                        col.highlight
                          ? "border-[#f3f0ee] bg-[#f3f0ee] text-[#141413] hover:bg-white"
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
                      disabled={isCurrent || selecting}
                      className={cn(
                        "w-full",
                        col.highlight &&
                          "border-[#f3f0ee] bg-[#f3f0ee] text-[#141413] hover:bg-white",
                      )}
                      variant={col.highlight ? "default" : "outline"}
                      onClick={() =>
                        onSelectPlan?.(col.id as Exclude<PlanTier, "FREE">)
                      }
                    >
                      {isCurrent
                        ? "Current"
                        : selecting
                          ? "Redirecting…"
                          : `Upgrade to ${col.label}`}
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        <p className="mt-3 text-xs text-[#696969]">
          Feature limits and AI credits are separate. Zero credits stops new AI
          work — projects and saved answers stay.
        </p>
      </div>
    );
  }

  return (
    <div className={cn("w-full", className)}>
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
            {PLAN_TABLE_ROWS.map((row) => (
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
                        disabled={normalized === col.id || selecting}
                        onClick={() =>
                          onSelectPlan?.(col.id as Exclude<PlanTier, "FREE">)
                        }
                      >
                        {normalized === col.id
                          ? "Current"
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
      <p className="mt-2 text-xs text-[#696969]">
        Plans unlock features and allotments. AI credits meter processing —
        projects and saved answers stay when the balance hits zero. Credit
        amounts are a beta hypothesis.
      </p>
    </div>
  );
}
