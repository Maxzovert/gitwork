-- AlterTable
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "stripeCustomerId" TEXT;

-- CreateEnum
CREATE TYPE "PromoClaimStatus" AS ENUM (
  'RESERVED',
  'ACTIVE_TRIAL',
  'ACTIVE_PAID',
  'CANCEL_AT_PERIOD_END',
  'CANCELLED',
  'EXPIRED',
  'FAILED'
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "PromoCampaign" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "maxClaims" INTEGER NOT NULL DEFAULT 100,
    "claimedCount" INTEGER NOT NULL DEFAULT 0,
    "title" TEXT NOT NULL DEFAULT 'Get 1 Month of Gitwork Pro FREE',
    "description" TEXT DEFAULT 'We''re giving our first 100 users exclusive access to Gitwork Pro.',
    "badgeLabel" TEXT DEFAULT '1 Month FREE Pro',
    "expiresAt" TIMESTAMP(3),
    "trialDays" INTEGER NOT NULL DEFAULT 30,
    "planTier" "PlanTier" NOT NULL DEFAULT 'BASIC',
    "showLanding" BOOLEAN NOT NULL DEFAULT true,
    "showDashboard" BOOLEAN NOT NULL DEFAULT true,
    "failedSetups" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "PromoCampaign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "PromoClaim" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "campaignId" TEXT NOT NULL DEFAULT 'default',
    "userId" TEXT NOT NULL,
    "status" "PromoClaimStatus" NOT NULL DEFAULT 'RESERVED',
    "slotNumber" INTEGER,
    "reservationExpiresAt" TIMESTAMP(3),
    "stripeCustomerId" TEXT,
    "stripeSubscriptionId" TEXT,
    "stripeCheckoutSessionId" TEXT,
    "trialStartsAt" TIMESTAMP(3),
    "trialEndsAt" TIMESTAMP(3),
    "currentPeriodEnd" TIMESTAMP(3),
    "cancelAtPeriodEnd" BOOLEAN NOT NULL DEFAULT false,
    "cancelledAt" TIMESTAMP(3),
    "paymentMethodBrand" TEXT,
    "paymentMethodLast4" TEXT,
    "lastError" TEXT,

    CONSTRAINT "PromoClaim_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "User_stripeCustomerId_key" ON "User"("stripeCustomerId");
CREATE UNIQUE INDEX IF NOT EXISTS "PromoClaim_userId_key" ON "PromoClaim"("userId");
CREATE UNIQUE INDEX IF NOT EXISTS "PromoClaim_stripeSubscriptionId_key" ON "PromoClaim"("stripeSubscriptionId");
CREATE UNIQUE INDEX IF NOT EXISTS "PromoClaim_stripeCheckoutSessionId_key" ON "PromoClaim"("stripeCheckoutSessionId");
CREATE UNIQUE INDEX IF NOT EXISTS "PromoClaim_campaignId_slotNumber_key" ON "PromoClaim"("campaignId", "slotNumber");
CREATE INDEX IF NOT EXISTS "PromoClaim_campaignId_status_idx" ON "PromoClaim"("campaignId", "status");
CREATE INDEX IF NOT EXISTS "PromoClaim_status_reservationExpiresAt_idx" ON "PromoClaim"("status", "reservationExpiresAt");

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "PromoClaim" ADD CONSTRAINT "PromoClaim_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "PromoCampaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "PromoClaim" ADD CONSTRAINT "PromoClaim_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

INSERT INTO "PromoCampaign" ("id", "updatedAt", "enabled")
VALUES ('default', CURRENT_TIMESTAMP, false)
ON CONFLICT ("id") DO NOTHING;
