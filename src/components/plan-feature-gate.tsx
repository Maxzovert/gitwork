"use client";

import { useState, type ReactNode } from "react";
import { Lock, Zap, type LucideIcon } from "lucide-react";

import { BuyCreditsDialog } from "@/components/buy-credits-dialog";
import { Button } from "@/components/ui/button";
import { planDisplayLabel } from "@/lib/plans";
import { cn } from "@/lib/utils";
import type { PlanTier } from "@prisma/client";

type PlanFeatureGateProps = {
  title: string;
  description: string;
  requiredPlan: PlanTier;
  icon?: LucideIcon;
  className?: string;
  /** Compact inline banner instead of full locked panel */
  variant?: "panel" | "banner";
  ctaLabel?: string;
};

/**
 * Locked-feature UI with an upgrade CTA that opens the plans tab.
 */
export function PlanFeatureGate({
  title,
  description,
  requiredPlan,
  icon: Icon = Lock,
  className,
  variant = "panel",
  ctaLabel,
}: PlanFeatureGateProps) {
  const [buyOpen, setBuyOpen] = useState(false);
  const planName = planDisplayLabel(requiredPlan);
  const label = ctaLabel ?? `Upgrade to ${planName}`;

  if (variant === "banner") {
    return (
      <>
        <div
          className={cn(
            "flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-dust bg-lifted px-4 py-3",
            className,
          )}
        >
          <div className="flex min-w-0 items-start gap-2.5">
            <Icon className="mt-0.5 size-4 shrink-0 text-signal" aria-hidden />
            <div className="min-w-0">
              <p className="text-sm font-medium text-ink">{title}</p>
              <p className="mt-0.5 text-xs leading-relaxed text-slate">
                {description}
              </p>
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 shrink-0 border-dust"
            onClick={() => setBuyOpen(true)}
          >
            <Zap className="size-3.5 text-signal" />
            {label}
          </Button>
        </div>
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
          "flex flex-col items-start gap-4 rounded-2xl border border-dashed border-[#d1cdc7] bg-[#fcfbfa] px-6 py-8",
          className,
        )}
      >
        <div className="flex size-11 items-center justify-center rounded-xl bg-[#141413] text-[#f3f0ee]">
          <Icon className="size-5" aria-hidden />
        </div>
        <div className="max-w-md space-y-2">
          <p className="text-[11px] font-semibold tracking-[0.08em] text-[#696969] uppercase">
            {planName} plan
          </p>
          <h3 className="font-display text-xl tracking-[-0.02em] text-[#141413]">
            {title}
          </h3>
          <p className="text-sm leading-relaxed text-[#696969]">{description}</p>
        </div>
        <Button type="button" onClick={() => setBuyOpen(true)} className="gap-2">
          <Zap className="size-4 text-[#f3f0ee]/90" />
          {label}
        </Button>
      </div>
      <BuyCreditsDialog
        open={buyOpen}
        onOpenChange={setBuyOpen}
        defaultTab="plans"
      />
    </>
  );
}

type PlanLockedOverlayProps = {
  locked: boolean;
  gate: ReactNode;
  children: ReactNode;
};

/** Renders children when unlocked; otherwise the gate. */
export function PlanLockedSwap({
  locked,
  gate,
  children,
}: PlanLockedOverlayProps) {
  if (locked) return <>{gate}</>;
  return <>{children}</>;
}
