-- B6d: a shop's move from an earlier price to its plan's current one (docs/design/billing.md)
ALTER TABLE "Subscription" ADD COLUMN "priceMoveToId" TEXT;
ALTER TABLE "Subscription" ADD COLUMN "priceMoveAt" TIMESTAMP(3);

CREATE INDEX "Subscription_priceMoveAt_idx" ON "Subscription"("priceMoveAt");

ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_priceMoveToId_fkey" FOREIGN KEY ("priceMoveToId") REFERENCES "PlanPrice"("id") ON DELETE SET NULL ON UPDATE CASCADE;
