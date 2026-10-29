-- AlterTable
ALTER TABLE "entities" ADD COLUMN     "entityTypeId" TEXT;

-- CreateTable
CREATE TABLE "entity_types" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "description" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tenantId" TEXT NOT NULL,

    CONSTRAINT "entity_types_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "entity_types_tenantId_idx" ON "entity_types"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "entity_types_tenantId_key_key" ON "entity_types"("tenantId", "key");

-- CreateIndex
CREATE INDEX "entities_entityTypeId_idx" ON "entities"("entityTypeId");

-- AddForeignKey
ALTER TABLE "entity_types" ADD CONSTRAINT "entity_types_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entities" ADD CONSTRAINT "entities_entityTypeId_fkey" FOREIGN KEY ("entityTypeId") REFERENCES "entity_types"("id") ON DELETE SET NULL ON UPDATE CASCADE;
