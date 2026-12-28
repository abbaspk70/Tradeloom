-- The price notice period, set on the owner area's Plans screen (docs/design/billing.md § 2):
-- 30 days, as the constant was until now.
ALTER TABLE "BillingSettings" ADD COLUMN "priceNoticeDays" INTEGER NOT NULL DEFAULT 30;
