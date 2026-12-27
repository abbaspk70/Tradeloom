-- Refunds subtracted from the owner's income (docs/design/billing.md, B6e)
ALTER TABLE "Payment" ADD COLUMN "refunded" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Payment" ADD COLUMN "refundedTax" INTEGER NOT NULL DEFAULT 0;
