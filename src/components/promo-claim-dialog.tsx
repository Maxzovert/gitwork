"use client";

import { Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PromoCountdown } from "@/components/promo-countdown";
import { api } from "@/trpc/react";

type PromoClaimDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function PromoClaimDialog({ open, onOpenChange }: PromoClaimDialogProps) {
  const terms = api.promo.getOfferTerms.useQuery(undefined, {
    enabled: open,
    staleTime: 15_000,
  });
  const start = api.promo.startClaim.useMutation({
    onError: (err) => toast.error(err.message),
  });

  const onClaim = async () => {
    const result = await start.mutateAsync();
    window.location.href = result.url;
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg border-[#d1cdc7] bg-white p-0 sm:rounded-2xl">
        <DialogHeader className="border-b border-[#d1cdc7] bg-[#fff8f4] px-5 py-4 text-left">
          <DialogTitle className="font-display flex items-center gap-2 text-lg tracking-[-0.02em] text-[#141413]">
            <Sparkles className="size-4 text-[#cf4500]" />
            {terms.data?.title ?? "1 Month of Gitwork Pro FREE"}
          </DialogTitle>
          <DialogDescription className="text-sm text-[#6b3d26]">
            {terms.data?.description ??
              "Limited to the first eligible users. Payment method required for renewal after the free month."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 px-5 py-4 text-sm text-[#141413]">
          {terms.isLoading ? (
            <div className="flex items-center gap-2 text-[#696969]">
              <Loader2 className="size-4 animate-spin" />
              Loading offer…
            </div>
          ) : (
            <>
              <ul className="space-y-2 text-[#696969]">
                <li>
                  • Full <strong className="text-[#141413]">Pro</strong> access
                  for {terms.data?.trialDays ?? 30} days —{" "}
                  <strong className="text-[#141413]">
                    {terms.data?.zeroTodayLabel ?? "$0"}
                  </strong>{" "}
                  today.
                </li>
                <li>
                  • After the free month:{" "}
                  <strong className="text-[#141413]">
                    {terms.data?.priceLabel}
                  </strong>{" "}
                  / month, billed automatically.
                </li>
                <li>• Cancel anytime before renewal — keep Pro until trial ends.</li>
                <li>
                  • Only{" "}
                  <strong className="text-[#141413]">
                    {terms.data?.remaining ?? "—"}
                  </strong>{" "}
                  of {terms.data?.maxClaims ?? 100} spots left.
                </li>
              </ul>

              {terms.data?.expiresAt ? (
                <p className="rounded-xl border border-[#d1cdc7] bg-[#f3f0ee] px-3 py-2 text-xs text-[#696969]">
                  Campaign ends in{" "}
                  <PromoCountdown
                    endsAt={terms.data.expiresAt}
                    className="font-semibold tabular-nums text-[#141413]"
                  />
                </p>
              ) : null}

              <p className="text-xs leading-relaxed text-[#696969]">
                {terms.data?.renewalDisclosure}
              </p>

              {!terms.data?.eligible ? (
                <p className="rounded-xl border border-[#f3cfc9] bg-[#fdecea] px-3 py-2 text-sm text-[#8a1f11]">
                  {terms.data?.reason ?? "You are not eligible for this offer."}
                </p>
              ) : null}
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#d1cdc7] px-5 py-3">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Not now
          </Button>
          <Button
            type="button"
            disabled={!terms.data?.eligible || start.isPending || terms.isLoading}
            onClick={() => void onClaim()}
          >
            {start.isPending ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Redirecting…
              </>
            ) : (
              "Claim free month"
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
