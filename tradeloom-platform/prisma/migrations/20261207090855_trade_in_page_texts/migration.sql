-- AlterTable
ALTER TABLE "TradeInSettings" ADD COLUMN     "descriptionTemplate" TEXT,
ADD COLUMN     "faq" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "seoDescriptionTemplate" TEXT,
ADD COLUMN     "seoTitleTemplate" TEXT;

-- CreateTable
CREATE TABLE "TradeInPageText" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "description" TEXT,
    "seoTitle" TEXT,
    "seoDescription" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TradeInPageText_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TradeInPageText_entityId_idx" ON "TradeInPageText"("entityId");

-- CreateIndex
CREATE UNIQUE INDEX "TradeInPageText_tenantId_entityId_key" ON "TradeInPageText"("tenantId", "entityId");

-- AddForeignKey
ALTER TABLE "TradeInPageText" ADD CONSTRAINT "TradeInPageText_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TradeInPageText" ADD CONSTRAINT "TradeInPageText_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "Entity"("id") ON DELETE CASCADE ON UPDATE CASCADE;
