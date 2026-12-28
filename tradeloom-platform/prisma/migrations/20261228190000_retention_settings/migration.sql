-- The operator's retention periods (docs/design/personal-data.md): one row. The trade-in
-- period keeps today's 3 months; the new periods start empty (never) until the operator
-- sets them. updatedAt in the past, so the trade-in erasure goes on without a pause.
CREATE TABLE "RetentionSettings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "rejectedSignupDays" INTEGER,
    "endedShopMonths" INTEGER,
    "tradeInClosedMonths" INTEGER NOT NULL,
    "tradeInOpenMonths" INTEGER,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RetentionSettings_pkey" PRIMARY KEY ("id")
);

INSERT INTO "RetentionSettings" ("id", "tradeInClosedMonths", "updatedAt")
VALUES (1, 3, TIMESTAMP '2026-01-01 00:00:00');

-- When a subscription ended; the ended ones so far count from their last change
ALTER TABLE "Subscription" ADD COLUMN "endedAt" TIMESTAMP(3);
UPDATE "Subscription" SET "endedAt" = "updatedAt" WHERE "state" = 'ended';
