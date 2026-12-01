"use client";

import { useState } from "react";
import { Coins, Loader2, X } from "lucide-react";
import { toast } from "sonner";

import { api } from "@/trpc/react";
import { Button } from "@/components/ui/button";
import { PlanComparisonTable } from "@/components/plan-comparison-table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

type BuyCreditsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultTab?: "plans" | "credits";
};

type Selection =
  | { kind: "plan"; productId: "pro_30d" | "plus_30d" }
  | { kind: "credits"; packId: "topup_10k" | "topup_50k" | "topup_150k" };

export function BuyCreditsDialog({
  open,
  onOpenChange,
  defaultTab = "plans",
}: BuyCreditsDialogProps) {
  const catalog = api.billing.getCatalog.useQuery(undefined, {
    enabled: open,
    staleTime: 60_000,
  });
  const credits = api.settings.getCredits.useQuery(undefined, {
    enabled: open,
    staleTime: 15_000,
  });
  const checkout = api.billing.createCheckoutSession.useMutation({
    onError: (err) => toast.error(err.message),
  });
  const [tab, setTab] = useState<"plans" | "credits">(defaultTab);
  const [selected, setSelected] = useState<Selection>({
    kind: "plan",
    productId: "plus_30d",
  });

  const onBuy = async (override?: Selection) => {
    const payload = override ?? selected;
    const result = await checkout.mutateAsync(payload);
    window.location.href = result.url;
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className={cn(
          "gap-0 overflow-hidden border-[#d1cdc7] bg-white p-0 shadow-xl",
          "flex max-h-[min(92vh,900px)] w-[calc(100%-1rem)] flex-col",
          "sm:max-w-5xl",
        )}
      >
        <DialogHeader className="relative shrink-0 border-b border-[#d1cdc7] bg-[#f3f0ee] px-5 py-4 pr-14 text-left">
          <DialogTitle className="font-display text-lg tracking-[-0.02em] text-[#141413]">
            Plans & credits
          </DialogTitle>
          <DialogDescription className="text-sm text-[#696969]">
            Full plan comparison. Upgrade for deeper Q&A, or top up AI credits
            anytime.
          </DialogDescription>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            aria-label="Close"
            className="absolute top-3 right-3 flex size-9 items-center justify-center rounded-full border border-[#d1cdc7] bg-white text-[#141413] shadow-sm transition-colors hover:bg-[#faf8f6]"
          >
            <X className="size-4" />
          </button>
        </DialogHeader>

        <div className="flex shrink-0 gap-1 border-b border-[#d1cdc7] px-5 pt-3">
          {(
            [
              { id: "plans" as const, label: "Plans" },
              { id: "credits" as const, label: "Top up credits" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                if (item.id === "plans") {
                  setSelected({ kind: "plan", productId: "plus_30d" });
                } else {
                  setSelected({ kind: "credits", packId: "topup_50k" });
                }
              }}
              className={cn(
                "rounded-t-lg px-3 py-2 text-sm font-medium transition-colors",
                tab === item.id
                  ? "bg-white text-[#141413] shadow-[0_-1px_0_0_#d1cdc7]"
                  : "text-[#696969] hover:text-[#141413]",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {catalog.isLoading ? (
            <div className="flex items-center gap-2 py-8 text-sm text-[#696969]">
              <Loader2 className="size-4 animate-spin" />
              Loading…
            </div>
          ) : !catalog.data?.configured ? (
            <div className="rounded-xl border border-dashed border-[#d1cdc7] bg-[#f3f0ee] px-4 py-5 text-sm text-[#696969]">
              Stripe is not configured yet. Add{" "}
              <code className="rounded bg-white px-1 py-0.5 text-xs">
                STRIPE_SECRET_KEY
              </code>{" "}
              and{" "}
              <code className="rounded bg-white px-1 py-0.5 text-xs">
                STRIPE_WEBHOOK_SECRET
              </code>{" "}
              to your environment, then restart the app.
            </div>
          ) : tab === "plans" ? (
            <PlanComparisonTable
              layout="table"
              variant="credits"
              currentPlan={credits.data?.plan}
              currency={catalog.data.currency}
              selecting={checkout.isPending}
              onSelectPlan={(plan) => {
                const productId = plan === "BASIC" ? "pro_30d" : "plus_30d";
                const next = {
                  kind: "plan" as const,
                  productId: productId as "pro_30d" | "plus_30d",
                };
                setSelected(next);
                void onBuy(next);
              }}
            />
          ) : (
            <div className="mx-auto max-w-lg space-y-3">
              {catalog.data.packs.map((pack) => {
                const active =
                  selected.kind === "credits" && selected.packId === pack.id;
                return (
                  <button
                    key={pack.id}
                    type="button"
                    onClick={() =>
                      setSelected({
                        kind: "credits",
                        packId: pack.id as
                          | "topup_10k"
                          | "topup_50k"
                          | "topup_150k",
                      })
                    }
                    className={cn(
                      "flex w-full items-start gap-3 rounded-xl border p-4 text-left transition-colors",
                      active
                        ? "border-[#141413] bg-[#141413] text-[#f3f0ee]"
                        : "border-[#d1cdc7] bg-white text-[#141413] hover:bg-[#faf8f6]",
                    )}
                  >
                    <Coins
                      className={cn(
                        "mt-0.5 size-4 shrink-0",
                        active ? "text-[#f3f0ee]" : "text-[#cf4500]",
                      )}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="font-medium tracking-[-0.02em]">
                          {pack.name}
                        </p>
                        <p className="text-sm font-semibold">{pack.priceLabel}</p>
                      </div>
                      <p
                        className={cn(
                          "mt-0.5 text-sm",
                          active ? "text-[#f3f0ee]/80" : "text-[#696969]",
                        )}
                      >
                        {pack.credits.toLocaleString()} credits ·{" "}
                        {pack.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {tab === "credits" ? (
          <div className="flex shrink-0 items-center justify-end gap-2 border-t border-[#d1cdc7] px-5 py-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={
                !catalog.data?.configured ||
                checkout.isPending ||
                catalog.isLoading
              }
              onClick={() => void onBuy()}
            >
              {checkout.isPending ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Redirecting…
                </>
              ) : (
                "Continue to Stripe"
              )}
            </Button>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
