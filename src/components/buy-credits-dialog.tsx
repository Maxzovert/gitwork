"use client";

import { useMemo, useState } from "react";
import { Coins, Loader2, Tag, X } from "lucide-react";
import { toast } from "sonner";

import type { PlanBillingInterval } from "@/lib/billing-currency";
import { planProductId, type PlanProductId } from "@/lib/stripe";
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
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type BuyCreditsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultTab?: "plans" | "credits";
};

type Selection =
  | { kind: "plan"; productId: PlanProductId }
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
  const [interval, setInterval] = useState<PlanBillingInterval>("month");
  const [selected, setSelected] = useState<Selection>({
    kind: "plan",
    productId: "plus_30d",
  });
  const [couponCode, setCouponCode] = useState("");
  const [couponDraft, setCouponDraft] = useState("");

  const previewInput = useMemo(() => {
    if (selected.kind === "credits") {
      return {
        kind: "credits" as const,
        packId: selected.packId,
        couponCode: couponCode || undefined,
      };
    }
    return {
      kind: "plan" as const,
      productId: selected.productId,
      couponCode: couponCode || undefined,
    };
  }, [selected, couponCode]);

  const preview = api.billing.previewCheckout.useQuery(previewInput, {
    enabled: open && Boolean(catalog.data?.configured),
    staleTime: 5_000,
    retry: false,
  });

  const offers = catalog.data?.offers ?? [];
  const visibleOffers = offers.filter((offer) => {
    if (tab === "plans") {
      return offer.scope === "ALL" || offer.scope === "PLANS";
    }
    return offer.scope === "ALL" || offer.scope === "CREDITS";
  });

  const onBuy = async (override?: Selection) => {
    const payload = override ?? selected;
    const result = await checkout.mutateAsync({
      ...payload,
      couponCode: couponCode || undefined,
    });
    window.location.href = result.url;
  };

  const applyCoupon = () => {
    const next = couponDraft.trim().toUpperCase();
    setCouponCode(next);
    if (!next) {
      toast.message("Coupon cleared");
      return;
    }
    toast.success(`Coupon ${next} applied`);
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
                  setSelected({
                    kind: "plan",
                    productId: planProductId("PRO", interval),
                  });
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
          {visibleOffers.length ? (
            <div className="mb-4 space-y-2">
              {visibleOffers.map((offer) => (
                <div
                  key={offer.id}
                  className="flex items-start gap-3 rounded-xl border border-[#f3cfc9] bg-[#fff8f4] px-3.5 py-3"
                >
                  <Tag className="mt-0.5 size-4 shrink-0 text-[#cf4500]" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-[#141413]">
                        {offer.title}
                      </p>
                      {offer.badgeLabel ? (
                        <span className="rounded-full bg-[#fde8de] px-2 py-0.5 text-[11px] font-semibold tracking-wide text-[#cf4500] uppercase">
                          {offer.badgeLabel}
                        </span>
                      ) : null}
                    </div>
                    {offer.description ? (
                      <p className="mt-0.5 text-sm text-[#6b3d26]">
                        {offer.description}
                      </p>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          ) : null}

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
              interval={interval}
              onIntervalChange={(next) => {
                setInterval(next);
                setSelected({
                  kind: "plan",
                  productId: planProductId("PRO", next),
                });
              }}
              selecting={checkout.isPending}
              onSelectPlan={(plan, nextInterval) => {
                const next = {
                  kind: "plan" as const,
                  productId: planProductId(plan, nextInterval),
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

        <div className="shrink-0 space-y-3 border-t border-[#d1cdc7] px-5 py-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="flex min-w-0 flex-1 gap-2">
              <Input
                value={couponDraft}
                onChange={(event) => setCouponDraft(event.target.value)}
                placeholder="Coupon code"
                className="h-10 uppercase"
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    applyCoupon();
                  }
                }}
              />
              <Button type="button" variant="outline" onClick={applyCoupon}>
                Apply
              </Button>
            </div>
            <div className="min-w-[11rem] text-right text-sm">
              {preview.isFetching ? (
                <span className="inline-flex items-center gap-1.5 text-[#696969]">
                  <Loader2 className="size-3.5 animate-spin" />
                  Pricing…
                </span>
              ) : preview.data?.discountMinor ? (
                <div>
                  <p className="text-xs text-[#696969] line-through">
                    {preview.data.originalPriceLabel}
                  </p>
                  <p className="font-semibold text-[#141413]">
                    {preview.data.priceLabel}
                    {preview.data.discountLabel ? (
                      <span className="ml-1.5 text-xs font-medium text-[#cf4500]">
                        {preview.data.discountLabel}
                      </span>
                    ) : null}
                  </p>
                </div>
              ) : preview.error ? (
                <p className="text-xs text-[#8a1f11]">{preview.error.message}</p>
              ) : preview.data ? (
                <p className="font-semibold text-[#141413]">
                  {preview.data.priceLabel}
                </p>
              ) : null}
            </div>
          </div>

          {tab === "credits" ? (
            <div className="flex items-center justify-end gap-2">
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
                  catalog.isLoading ||
                  Boolean(preview.error)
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
          ) : (
            <p className="text-xs text-[#696969]">
              Active offers apply automatically on plan checkout. Enter a coupon
              above to override with a code.
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
