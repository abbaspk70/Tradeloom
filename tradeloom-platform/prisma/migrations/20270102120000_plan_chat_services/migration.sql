-- How many of the chat's own services (ChatSimpleService) a plan gives (docs/design/billing.md § 3):
-- 200 as before, 2,000 on Chat Pro and the demo plan (a large shop's price list fits)
ALTER TABLE "Plan" ADD COLUMN "chatServices" INTEGER NOT NULL DEFAULT 200;
ALTER TABLE "Tenant" ADD COLUMN "chatServices" INTEGER NOT NULL DEFAULT 200;

UPDATE "Plan" SET "chatServices" = 2000 WHERE "key" IN ('chat_pro', 'demo');

-- Each shop gets its plan's number (billing-service writes it from now on)
UPDATE "Tenant" t SET "chatServices" = p."chatServices"
FROM "Subscription" s JOIN "Plan" p ON p."key" = s."planKey"
WHERE s."tenantId" = t."id";
