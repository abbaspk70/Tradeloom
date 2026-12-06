-- CreateEnum
CREATE TYPE "TradeInRequestStatus" AS ENUM ('received', 'device_arrived', 'checked', 'final_price', 'paid', 'returned');

-- CreateEnum
CREATE TYPE "TradeInPayoutMethod" AS ENUM ('swish', 'bank_transfer', 'store_credit');

-- CreateTable
CREATE TABLE "TradeInRequest" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "status" "TradeInRequestStatus" NOT NULL DEFAULT 'received',
    "customerName" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "street" TEXT,
    "postalCode" TEXT,
    "city" TEXT,
    "shopifyCustomerId" TEXT,
    "payoutMethod" "TradeInPayoutMethod" NOT NULL,
    "payoutDetails" TEXT,
    "offerTotal" DECIMAL(10,2) NOT NULL,
    "note" TEXT,
    "closedAt" TIMESTAMP(3),
    "erasedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TradeInRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TradeInRequestDevice" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "deviceName" TEXT NOT NULL,
    "storage" TEXT,
    "attributes" JSONB NOT NULL,
    "answers" JSONB NOT NULL,
    "basePrice" DECIMAL(10,2) NOT NULL,
    "offer" DECIMAL(10,2) NOT NULL,
    "finalPrice" DECIMAL(10,2),
    "position" INTEGER NOT NULL,

    CONSTRAINT "TradeInRequestDevice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TradeInRequest_tenantId_status_idx" ON "TradeInRequest"("tenantId", "status");

-- CreateIndex
CREATE INDEX "TradeInRequest_closedAt_idx" ON "TradeInRequest"("closedAt");

-- CreateIndex
CREATE UNIQUE INDEX "TradeInRequest_tenantId_number_key" ON "TradeInRequest"("tenantId", "number");

-- CreateIndex
CREATE INDEX "TradeInRequestDevice_requestId_idx" ON "TradeInRequestDevice"("requestId");

-- CreateIndex
CREATE INDEX "TradeInRequestDevice_tenantId_idx" ON "TradeInRequestDevice"("tenantId");

-- AddForeignKey
ALTER TABLE "TradeInRequest" ADD CONSTRAINT "TradeInRequest_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TradeInRequestDevice" ADD CONSTRAINT "TradeInRequestDevice_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "TradeInRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;
