-- Prices are in the shop's currency (BusinessProfile.currency) since 2026-11-08; no code reads this column.
ALTER TABLE "Service" DROP COLUMN "currency";
