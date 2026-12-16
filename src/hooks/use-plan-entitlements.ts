"use client";

import { api } from "@/trpc/react";
import {
  getPlanEntitlements,
  planAllows,
  type FeatureAccess,
  type PlanEntitlements,
} from "@/lib/plans";
import type { PlanTier } from "@prisma/client";

export function usePlanEntitlements() {
  const credits = api.settings.getCredits.useQuery(undefined, {
    staleTime: 15_000,
  });

  const plan = (credits.data?.plan ?? "FREE") as PlanTier;
  const entitlements =
    (credits.data?.entitlements as PlanEntitlements | undefined) ??
    getPlanEntitlements(plan);

  return {
    plan,
    entitlements,
    balance: credits.data?.balance ?? null,
    isLoading: credits.isLoading,
    isFetched: credits.isFetched,
    allows: (access: FeatureAccess, options?: { limitedOk?: boolean }) =>
      planAllows(access, options),
    refetch: credits.refetch,
  };
}
