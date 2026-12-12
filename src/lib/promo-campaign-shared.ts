import type { PromoCampaign } from "@prisma/client";

export const PROMO_CAMPAIGN_ID = "default";
export const PROMO_RESERVATION_MS = 30 * 60_000;

export function campaignIsOpen(campaign: PromoCampaign, now = new Date()) {
  if (!campaign.enabled) return false;
  if (campaign.expiresAt && campaign.expiresAt.getTime() <= now.getTime()) {
    return false;
  }
  if (campaign.claimedCount >= campaign.maxClaims) return false;
  return true;
}
