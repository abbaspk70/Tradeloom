-- CreateEnum
CREATE TYPE "EntityDraftAction" AS ENUM ('createEntity');

-- CreateTable
CREATE TABLE "EntityChangeSet" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "status" "ContentChangeSetStatus" NOT NULL DEFAULT 'pending',
    "createdByUserId" TEXT NOT NULL,
    "createdByApiTokenId" TEXT,
    "decidedByUserId" TEXT,
    "decidedAt" TIMESTAMP(3),
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "tenantId" TEXT NOT NULL,

    CONSTRAINT "EntityChangeSet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EntityDraft" (
    "id" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "action" "EntityDraftAction" NOT NULL,
    "targetId" TEXT NOT NULL,
    "entityId" TEXT,
    "payload" JSONB NOT NULL,
    "status" "ContentDraftStatus" NOT NULL DEFAULT 'pending',
    "error" TEXT,
    "warnings" TEXT[],
    "appliedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "changeSetId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,

    CONSTRAINT "EntityDraft_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EntityChangeSet_tenantId_status_createdAt_idx" ON "EntityChangeSet"("tenantId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "EntityDraft_changeSetId_position_idx" ON "EntityDraft"("changeSetId", "position");

-- CreateIndex
CREATE INDEX "EntityDraft_tenantId_idx" ON "EntityDraft"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "EntityDraft_changeSetId_action_targetId_key" ON "EntityDraft"("changeSetId", "action", "targetId");

-- AddForeignKey
ALTER TABLE "EntityChangeSet" ADD CONSTRAINT "EntityChangeSet_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntityDraft" ADD CONSTRAINT "EntityDraft_changeSetId_fkey" FOREIGN KEY ("changeSetId") REFERENCES "EntityChangeSet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntityDraft" ADD CONSTRAINT "EntityDraft_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

