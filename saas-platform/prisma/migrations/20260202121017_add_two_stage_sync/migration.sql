-- AlterTable
ALTER TABLE "SyncResource" ADD COLUMN     "creationSyncedAt" TIMESTAMP(3),
ADD COLUMN     "pendingRelationships" JSONB,
ADD COLUMN     "relationshipErrors" JSONB,
ADD COLUMN     "relationshipsSyncedAt" TIMESTAMP(3),
ADD COLUMN     "syncStage" TEXT;

-- CreateTable
CREATE TABLE "BulkSyncOperation" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "resourceType" TEXT NOT NULL,
    "currentStage" TEXT NOT NULL,
    "stage1Status" TEXT NOT NULL,
    "stage2Status" TEXT,
    "totalResources" INTEGER NOT NULL DEFAULT 0,
    "stage1Completed" INTEGER NOT NULL DEFAULT 0,
    "stage2Completed" INTEGER NOT NULL DEFAULT 0,
    "startedAt" TIMESTAMP(3),
    "stage1CompletedAt" TIMESTAMP(3),
    "stage2CompletedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "tenantId" TEXT NOT NULL,

    CONSTRAINT "BulkSyncOperation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BulkSyncOperation_tenantId_idx" ON "BulkSyncOperation"("tenantId");

-- CreateIndex
CREATE INDEX "BulkSyncOperation_tenantId_currentStage_idx" ON "BulkSyncOperation"("tenantId", "currentStage");

-- CreateIndex
CREATE INDEX "BulkSyncOperation_tenantId_provider_idx" ON "BulkSyncOperation"("tenantId", "provider");

-- CreateIndex
CREATE INDEX "SyncResource_tenantId_syncStage_idx" ON "SyncResource"("tenantId", "syncStage");

-- AddForeignKey
ALTER TABLE "BulkSyncOperation" ADD CONSTRAINT "BulkSyncOperation_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
