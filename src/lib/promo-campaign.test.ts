import { describe, expect, it } from "vitest";

import {
  campaignIsOpen,
  PROMO_RESERVATION_MS,
} from "./promo-campaign-shared";

describe("campaignIsOpen", () => {
  const base = {
    id: "default",
    createdAt: new Date(),
    updatedAt: new Date(),
    enabled: true,
    maxClaims: 100,
    claimedCount: 0,
    title: "Get 1 Month of Gitwork Pro FREE",
    description: null,
    badgeLabel: null,
    expiresAt: null as Date | null,
    trialDays: 30,
    planTier: "BASIC" as const,
    showLanding: true,
    showDashboard: true,
    failedSetups: 0,
  };

  it("is closed when disabled", () => {
    expect(campaignIsOpen({ ...base, enabled: false })).toBe(false);
  });

  it("is closed when filled", () => {
    expect(campaignIsOpen({ ...base, claimedCount: 100 })).toBe(false);
  });

  it("is closed when expired", () => {
    expect(
      campaignIsOpen({
        ...base,
        expiresAt: new Date(Date.now() - 60_000),
      }),
    ).toBe(false);
  });

  it("is open when enabled with remaining slots", () => {
    expect(
      campaignIsOpen({
        ...base,
        claimedCount: 27,
        expiresAt: new Date(Date.now() + 86_400_000),
      }),
    ).toBe(true);
  });
});

describe("promo reservation window", () => {
  it("uses a 30 minute reservation", () => {
    expect(PROMO_RESERVATION_MS).toBe(30 * 60_000);
  });
});
