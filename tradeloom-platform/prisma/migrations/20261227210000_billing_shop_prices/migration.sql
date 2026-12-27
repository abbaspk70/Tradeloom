-- A shop's own price (docs/design/billing.md § 5, B6b): a PlanPrice only that shop pays
ALTER TABLE "PlanPrice" ADD COLUMN "tenantId" TEXT;

ALTER TABLE "PlanPrice" ADD CONSTRAINT "PlanPrice_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE INDEX "PlanPrice_tenantId_idx" ON "PlanPrice"("tenantId");

-- The plan's current price per currency and interval, and each shop's own current one
DROP INDEX "PlanPrice_current_key";
CREATE UNIQUE INDEX "PlanPrice_current_key" ON "PlanPrice"("planKey", "currency", "interval") WHERE "current" AND "tenantId" IS NULL;
CREATE UNIQUE INDEX "PlanPrice_own_current_key" ON "PlanPrice"("tenantId", "planKey", "currency", "interval") WHERE "current" AND "tenantId" IS NOT NULL;

-- Checked at the statement's end, so deleting a shop takes its own prices and its subscription together
ALTER TABLE "Subscription" DROP CONSTRAINT "Subscription_planPriceId_fkey";
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_planPriceId_fkey" FOREIGN KEY ("planPriceId") REFERENCES "PlanPrice"("id") ON DELETE NO ACTION ON UPDATE CASCADE;
