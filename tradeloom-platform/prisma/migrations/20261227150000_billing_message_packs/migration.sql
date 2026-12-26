-- B5: extra chat messages bought for a month; the usage emails re-armed by them
CREATE TABLE "MessagePack" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "messages" INTEGER NOT NULL,
    "amount" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "stripeCheckoutSessionId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MessagePack_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "MessagePack_stripeCheckoutSessionId_key" ON "MessagePack"("stripeCheckoutSessionId");
CREATE INDEX "MessagePack_tenantId_month_idx" ON "MessagePack"("tenantId", "month");

ALTER TABLE "MessagePack" ADD CONSTRAINT "MessagePack_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ChatMonth" ADD COLUMN "alertedAllowance" INTEGER;
