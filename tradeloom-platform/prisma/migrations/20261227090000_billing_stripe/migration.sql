-- Billing B3 (docs/design/billing.md § 6): Stripe in test mode. Stripe ids on plans, prices
-- and subscriptions, what a shop pays, the portal's settings, and the webhook events handled.

-- AlterTable
ALTER TABLE "Plan" ADD COLUMN     "stripeProductId" TEXT;

-- AlterTable
ALTER TABLE "BillingSettings" ADD COLUMN     "stripePortalConfigId" TEXT;

-- AlterTable
ALTER TABLE "Subscription" ADD COLUMN     "cancelAtPeriodEnd" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "currency" "BillingCurrency",
ADD COLUMN     "currentPeriodEnd" TIMESTAMP(3),
ADD COLUMN     "interval" "BillingInterval",
ADD COLUMN     "planPriceId" TEXT,
ADD COLUMN     "stripeCustomerId" TEXT,
ADD COLUMN     "stripeSubscriptionId" TEXT;

-- CreateTable
CREATE TABLE "StripeEvent" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StripeEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Plan_stripeProductId_key" ON "Plan"("stripeProductId");

-- CreateIndex
CREATE UNIQUE INDEX "Subscription_stripeCustomerId_key" ON "Subscription"("stripeCustomerId");

-- CreateIndex
CREATE UNIQUE INDEX "Subscription_stripeSubscriptionId_key" ON "Subscription"("stripeSubscriptionId");

-- CreateIndex
CREATE INDEX "Subscription_planPriceId_idx" ON "Subscription"("planPriceId");

-- AddForeignKey
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_planPriceId_fkey" FOREIGN KEY ("planPriceId") REFERENCES "PlanPrice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
