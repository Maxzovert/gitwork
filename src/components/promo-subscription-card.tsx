"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { SettingsCard } from "@/components/settings/settings-ui";
import { api } from "@/trpc/react";

function formatWhen(value: Date | string | null | undefined) {
  if (!value) return "—";
  return new Date(value).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function PromoSubscriptionCard() {
  const utils = api.useUtils();
  const sub = api.promo.getMySubscription.useQuery(undefined, {
    staleTime: 15_000,
  });
  const cancel = api.promo.cancel.useMutation({
    onSuccess: async (result) => {
      toast.success(result.message);
      setConfirmOpen(false);
      await utils.promo.getMySubscription.invalidate();
      await utils.settings.getCredits.invalidate();
    },
    onError: (err) => toast.error(err.message),
  });
  const [confirmOpen, setConfirmOpen] = useState(false);

  if (sub.isLoading) {
    return (
      <div className="flex items-center gap-2 text-sm text-[#696969]">
        <Loader2 className="size-4 animate-spin" />
        Loading subscription…
      </div>
    );
  }

  const data = sub.data;
  if (
    !data ||
    !["ACTIVE_TRIAL", "ACTIVE_PAID", "CANCEL_AT_PERIOD_END"].includes(
      data.status,
    )
  ) {
    return null;
  }

  const statusLabel =
    data.status === "ACTIVE_TRIAL"
      ? "Free trial"
      : data.status === "CANCEL_AT_PERIOD_END"
        ? "Cancels at period end"
        : "Active paid";

  return (
    <SettingsCard title="Promotional Pro subscription">
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <p className="text-xs font-semibold tracking-[0.06em] text-[#696969] uppercase">
            Plan
          </p>
          <p className="mt-1 text-sm font-medium text-[#141413]">
            {data.planLabel}
          </p>
        </div>
        <div>
          <p className="text-xs font-semibold tracking-[0.06em] text-[#696969] uppercase">
            Status
          </p>
          <p className="mt-1 text-sm font-medium text-[#141413]">{statusLabel}</p>
        </div>
        <div>
          <p className="text-xs font-semibold tracking-[0.06em] text-[#696969] uppercase">
            Trial start
          </p>
          <p className="mt-1 text-sm text-[#141413]">
            {formatWhen(data.trialStartsAt)}
          </p>
        </div>
        <div>
          <p className="text-xs font-semibold tracking-[0.06em] text-[#696969] uppercase">
            Trial end
          </p>
          <p className="mt-1 text-sm text-[#141413]">
            {formatWhen(data.trialEndsAt)}
          </p>
        </div>
        <div>
          <p className="text-xs font-semibold tracking-[0.06em] text-[#696969] uppercase">
            Next billing
          </p>
          <p className="mt-1 text-sm text-[#141413]">
            {data.cancelAtPeriodEnd
              ? "Won’t renew"
              : formatWhen(data.currentPeriodEnd)}
          </p>
        </div>
        <div>
          <p className="text-xs font-semibold tracking-[0.06em] text-[#696969] uppercase">
            Next amount
          </p>
          <p className="mt-1 text-sm text-[#141413]">
            {data.cancelAtPeriodEnd
              ? "—"
              : `${data.nextAmountLabel} ${data.nextAmountCadence}`}
          </p>
        </div>
        <div className="sm:col-span-2">
          <p className="text-xs font-semibold tracking-[0.06em] text-[#696969] uppercase">
            Payment method
          </p>
          <p className="mt-1 text-sm text-[#141413]">
            {data.paymentMethodBrand && data.paymentMethodLast4
              ? `${data.paymentMethodBrand.toUpperCase()} •••• ${data.paymentMethodLast4}`
              : "On file with Stripe"}
          </p>
        </div>
      </div>

      {data.status !== "CANCEL_AT_PERIOD_END" ? (
        confirmOpen ? (
          <div className="rounded-xl border border-[#f3cfc9] bg-[#fff8f4] p-4">
            <p className="text-sm text-[#6b3d26]">
              Cancel renewal? You keep Pro until{" "}
              <strong>{formatWhen(data.trialEndsAt ?? data.currentPeriodEnd)}</strong>
              . No further charges after that.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setConfirmOpen(false)}
              >
                Keep subscription
              </Button>
              <Button
                type="button"
                disabled={cancel.isPending}
                onClick={() => cancel.mutate({ confirm: true })}
              >
                {cancel.isPending ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    Cancelling…
                  </>
                ) : (
                  "Confirm cancel"
                )}
              </Button>
            </div>
          </div>
        ) : (
          <Button
            type="button"
            variant="outline"
            onClick={() => setConfirmOpen(true)}
          >
            Cancel subscription
          </Button>
        )
      ) : (
        <p className="text-sm text-[#696969]">
          Cancellation is scheduled. Access continues until the period ends.
        </p>
      )}
    </div>
    </SettingsCard>
  );
}
