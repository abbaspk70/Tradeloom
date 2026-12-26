-- Billing B2 (docs/design/billing.md § 2, § 4): plans, prices and settings as data, one
-- Subscription per shop, Tenant.chatMessages. Seeded from the constants they replace;
-- every approved shop is free on its current plan, so nothing changes for anyone.

-- CreateEnum
CREATE TYPE "BillingCurrency" AS ENUM ('SEK', 'EUR');

-- CreateEnum
CREATE TYPE "BillingInterval" AS ENUM ('month', 'year');

-- CreateEnum
CREATE TYPE "SubscriptionState" AS ENUM ('pending', 'trialing', 'active', 'past_due', 'ended', 'free');

-- AlterTable
ALTER TABLE "Tenant" ADD COLUMN     "chatMessages" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "Plan" (
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "features" "TenantFeature"[],
    "monthlyMessages" INTEGER NOT NULL,
    "offered" BOOLEAN NOT NULL DEFAULT true,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Plan_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "PlanPrice" (
    "id" TEXT NOT NULL,
    "planKey" TEXT NOT NULL,
    "currency" "BillingCurrency" NOT NULL,
    "interval" "BillingInterval" NOT NULL,
    "amount" INTEGER NOT NULL,
    "stripePriceId" TEXT,
    "current" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlanPrice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BillingSettings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "trialDays" INTEGER NOT NULL,
    "trialMessages" INTEGER NOT NULL,
    "graceDays" INTEGER NOT NULL,
    "packMessages" INTEGER NOT NULL,
    "packPriceSek" INTEGER NOT NULL,
    "packPriceEur" INTEGER NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BillingSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Subscription" (
    "tenantId" TEXT NOT NULL,
    "planKey" TEXT NOT NULL,
    "state" "SubscriptionState" NOT NULL DEFAULT 'pending',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Subscription_pkey" PRIMARY KEY ("tenantId")
);

-- CreateIndex
CREATE UNIQUE INDEX "PlanPrice_stripePriceId_key" ON "PlanPrice"("stripePriceId");

-- CreateIndex
CREATE INDEX "PlanPrice_planKey_currency_interval_idx" ON "PlanPrice"("planKey", "currency", "interval");

-- CreateIndex
CREATE INDEX "Subscription_planKey_idx" ON "Subscription"("planKey");

-- AddForeignKey
ALTER TABLE "PlanPrice" ADD CONSTRAINT "PlanPrice_planKey_fkey" FOREIGN KEY ("planKey") REFERENCES "Plan"("key") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_planKey_fkey" FOREIGN KEY ("planKey") REFERENCES "Plan"("key") ON DELETE RESTRICT ON UPDATE CASCADE;


-- One current price per plan, currency and interval
CREATE UNIQUE INDEX "PlanPrice_current_key" ON "PlanPrice"("planKey", "currency", "interval") WHERE "current";

-- The plans and prices the constants held (billing.md § 3), yearly = 10 × monthly;
-- listed by position, highest first (the reorder convention)
INSERT INTO "Plan" ("key", "name", "features", "monthlyMessages", "offered", "position", "updatedAt") VALUES
  ('chat', 'Chat', ARRAY['chat']::"TenantFeature"[], 1000, true, 2, now()),
  ('chat_pro', 'Chat Pro', ARRAY['chat', 'catalog']::"TenantFeature"[], 3000, true, 1, now()),
  ('tradeloom', 'Tradeloom', ARRAY['chat', 'catalog', 'store_sync', 'trade_in']::"TenantFeature"[], 5000, true, 0, now());

INSERT INTO "PlanPrice" ("id", "planKey", "currency", "interval", "amount")
SELECT gen_random_uuid()::text, p."planKey", p."currency"::"BillingCurrency", i."interval"::"BillingInterval",
       p."monthly" * CASE i."interval" WHEN 'year' THEN 10 ELSE 1 END
FROM (VALUES
  ('chat', 'SEK', 49500), ('chat', 'EUR', 4500),
  ('chat_pro', 'SEK', 99500), ('chat_pro', 'EUR', 8900),
  ('tradeloom', 'SEK', 199500), ('tradeloom', 'EUR', 17900)
) AS p("planKey", "currency", "monthly")
CROSS JOIN (VALUES ('month'), ('year')) AS i("interval");

INSERT INTO "BillingSettings" ("id", "trialDays", "trialMessages", "graceDays", "packMessages", "packPriceSek", "packPriceEur", "updatedAt")
VALUES (1, 14, 200, 7, 1000, 14900, 1400, now());

-- Every shop's subscription: the plan its features are (a custom set: Tradeloom), free once
-- approved, pending before
INSERT INTO "Subscription" ("tenantId", "planKey", "state", "updatedAt")
SELECT t."id",
       CASE
         WHEN t."features" @> ARRAY['chat']::"TenantFeature"[] AND cardinality(t."features") = 1 THEN 'chat'
         WHEN t."features" @> ARRAY['chat', 'catalog']::"TenantFeature"[] AND cardinality(t."features") = 2 THEN 'chat_pro'
         ELSE 'tradeloom'
       END,
       CASE WHEN t."approval" = 'approved' THEN 'free' ELSE 'pending' END::"SubscriptionState",
       now()
FROM "Tenant" t;

-- The allowance chatAllowance(features) gave
UPDATE "Tenant" SET "chatMessages" = CASE
  WHEN "features" && ARRAY['store_sync', 'trade_in']::"TenantFeature"[] THEN 5000
  WHEN 'catalog' = ANY ("features") THEN 3000
  ELSE 1000
END;
