-- Paid Stripe invoices (docs/design/billing.md § 1, B6c): the owner's income
CREATE TYPE "PaymentKind" AS ENUM ('plan', 'pack');

CREATE TABLE "Payment" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT,
    "kind" "PaymentKind" NOT NULL,
    "currency" "BillingCurrency" NOT NULL,
    "amountPaid" INTEGER NOT NULL,
    "tax" INTEGER NOT NULL,
    "paidAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Payment_paidAt_idx" ON "Payment"("paidAt");
CREATE INDEX "Payment_tenantId_idx" ON "Payment"("tenantId");

ALTER TABLE "Payment" ADD CONSTRAINT "Payment_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE SET NULL ON UPDATE CASCADE;
