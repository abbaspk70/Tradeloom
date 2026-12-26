-- Billing B4 (docs/design/billing.md § 5): trials and failed payments. When a trial ends and
-- its reminder went, when a payment first failed (the grace days count from it).

-- AlterTable
ALTER TABLE "Subscription" ADD COLUMN     "pastDueSince" TIMESTAMP(3),
ADD COLUMN     "trialEndsAt" TIMESTAMP(3),
ADD COLUMN     "trialReminderSentAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "Subscription_state_idx" ON "Subscription"("state");
