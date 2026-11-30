"use client";

import { useState } from "react";
import { Timer, Zap } from "lucide-react";

import { BuyCreditsDialog } from "@/components/buy-credits-dialog";
import { useElapsedTimer } from "@/hooks/use-elapsed-timer";
import { api } from "@/trpc/react";
import { cn } from "@/lib/utils";

type ProcessingWaitHintProps = {
  active: boolean;
  /** Server-side start (indexing job) — keeps timer accurate across reloads. */
  startedAt?: Date | string | number | null;
  /** Delay before showing the upgrade nudge (ms). */
  upgradeAfterMs?: number;
  /** Short verb phrase shown before the timer, e.g. "Indexing". */
  label?: string;
  className?: string;
  /** Compact single-line variant for buttons / dialog footers. */
  compact?: boolean;
};

/**
 * Elapsed timer for long AI/repo jobs, with a soft upgrade CTA after a delay.
 * Place beside the progress surface the user is already watching.
 */
export function ProcessingWaitHint({
  active,
  startedAt,
  upgradeAfterMs = 10_000,
  label,
  className,
  compact = false,
}: ProcessingWaitHintProps) {
  const [buyOpen, setBuyOpen] = useState(false);
  const { elapsedMs, label: elapsed } = useElapsedTimer(active, startedAt);
  const credits = api.settings.getCredits.useQuery(undefined, {
    enabled: active,
    staleTime: 60_000,
  });

  if (!active) return null;

  const onTopPlan = credits.data?.plan === "PRO";
  const showUpgrade =
    !onTopPlan && elapsedMs >= upgradeAfterMs && credits.isFetched;

  if (compact) {
    return (
      <>
        <span
          className={cn(
            "inline-flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate",
            className,
          )}
        >
          <span className="inline-flex items-center gap-1.5 tabular-nums">
            <Timer className="size-3.5 shrink-0 opacity-70" aria-hidden />
            {label ? `${label} · ` : null}
            <span className="font-medium text-ink">{elapsed}</span>
          </span>
          {showUpgrade ? (
            <button
              type="button"
              onClick={() => setBuyOpen(true)}
              className="inline-flex items-center gap-1 font-medium text-signal underline-offset-2 hover:underline"
            >
              <Zap className="size-3" aria-hidden />
              Upgrade for faster processing
            </button>
          ) : null}
        </span>
        <BuyCreditsDialog
          open={buyOpen}
          onOpenChange={setBuyOpen}
          defaultTab="plans"
        />
      </>
    );
  }

  return (
    <>
      <div
        className={cn(
          "flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 text-xs text-slate",
          className,
        )}
      >
        <span className="inline-flex items-center gap-1.5 tabular-nums">
          <Timer className="size-3.5 shrink-0 opacity-70" aria-hidden />
          {label ? <span>{label}</span> : <span>Elapsed</span>}
          <span className="font-medium text-ink">{elapsed}</span>
        </span>
        {showUpgrade ? (
          <button
            type="button"
            onClick={() => setBuyOpen(true)}
            className="inline-flex items-center gap-1 rounded-md bg-[#fff8f4] px-2 py-1 font-medium text-[#6b3d26] ring-1 ring-[#d1cdc7]/80 transition-colors hover:bg-[#ffefe6]"
          >
            <Zap className="size-3 text-signal" aria-hidden />
            Upgrade plan for fast processing
          </button>
        ) : null}
      </div>
      <BuyCreditsDialog
        open={buyOpen}
        onOpenChange={setBuyOpen}
        defaultTab="plans"
      />
    </>
  );
}
