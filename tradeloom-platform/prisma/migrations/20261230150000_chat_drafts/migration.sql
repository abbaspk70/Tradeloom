-- CreateEnum
CREATE TYPE "ChatDraftAction" AS ENUM ('createQuestion', 'updateQuestion', 'deleteQuestion', 'createService', 'updateService', 'deleteService');

-- CreateTable
CREATE TABLE "ChatChangeSet" (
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

    CONSTRAINT "ChatChangeSet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChatDraft" (
    "id" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "action" "ChatDraftAction" NOT NULL,
    "targetId" TEXT NOT NULL,
    "before" JSONB,
    "payload" JSONB NOT NULL,
    "status" "ContentDraftStatus" NOT NULL DEFAULT 'pending',
    "error" TEXT,
    "warnings" TEXT[],
    "appliedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "changeSetId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,

    CONSTRAINT "ChatDraft_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ChatChangeSet_tenantId_status_createdAt_idx" ON "ChatChangeSet"("tenantId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "ChatDraft_changeSetId_position_idx" ON "ChatDraft"("changeSetId", "position");

-- CreateIndex
CREATE INDEX "ChatDraft_tenantId_idx" ON "ChatDraft"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "ChatDraft_changeSetId_action_targetId_key" ON "ChatDraft"("changeSetId", "action", "targetId");

-- AddForeignKey
ALTER TABLE "ChatChangeSet" ADD CONSTRAINT "ChatChangeSet_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatDraft" ADD CONSTRAINT "ChatDraft_changeSetId_fkey" FOREIGN KEY ("changeSetId") REFERENCES "ChatChangeSet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatDraft" ADD CONSTRAINT "ChatDraft_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
