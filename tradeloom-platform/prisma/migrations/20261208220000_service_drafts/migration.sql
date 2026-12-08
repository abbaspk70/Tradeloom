-- CreateEnum
CREATE TYPE "ServiceDraftAction" AS ENUM ('updateService', 'updateServiceType', 'updateServiceOption');

-- CreateTable
CREATE TABLE "ServiceChangeSet" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "status" "ContentChangeSetStatus" NOT NULL DEFAULT 'pending',
    "createdByUserId" TEXT NOT NULL,
    "createdByApiTokenId" TEXT,
    "guidelinesUpdatedAt" TIMESTAMP(3),
    "decidedByUserId" TEXT,
    "decidedAt" TIMESTAMP(3),
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "tenantId" TEXT NOT NULL,

    CONSTRAINT "ServiceChangeSet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServiceDraft" (
    "id" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "action" "ServiceDraftAction" NOT NULL,
    "targetId" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "baseUpdatedAt" TIMESTAMP(3) NOT NULL,
    "status" "ContentDraftStatus" NOT NULL DEFAULT 'pending',
    "error" TEXT,
    "warnings" TEXT[],
    "appliedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "changeSetId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,

    CONSTRAINT "ServiceDraft_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ServiceChangeSet_tenantId_status_createdAt_idx" ON "ServiceChangeSet"("tenantId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "ServiceDraft_changeSetId_position_idx" ON "ServiceDraft"("changeSetId", "position");

-- CreateIndex
CREATE INDEX "ServiceDraft_tenantId_idx" ON "ServiceDraft"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "ServiceDraft_changeSetId_action_targetId_key" ON "ServiceDraft"("changeSetId", "action", "targetId");

-- AddForeignKey
ALTER TABLE "ServiceChangeSet" ADD CONSTRAINT "ServiceChangeSet_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceDraft" ADD CONSTRAINT "ServiceDraft_changeSetId_fkey" FOREIGN KEY ("changeSetId") REFERENCES "ServiceChangeSet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceDraft" ADD CONSTRAINT "ServiceDraft_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

