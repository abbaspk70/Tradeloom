-- CreateEnum
CREATE TYPE "ContentChangeSetStatus" AS ENUM ('pending', 'applying', 'applied', 'failed', 'rejected');

-- CreateEnum
CREATE TYPE "ContentDraftAction" AS ENUM ('createNode', 'updateNode', 'reorderNodes', 'setCollectionRule');

-- CreateEnum
CREATE TYPE "ContentDraftStatus" AS ENUM ('pending', 'excluded', 'applied', 'queued', 'stale', 'failed');

-- CreateTable
CREATE TABLE "ContentGuidelines" (
    "id" TEXT NOT NULL,
    "text" TEXT NOT NULL DEFAULT '',
    "seoTitleMax" INTEGER NOT NULL DEFAULT 70,
    "seoDescriptionMax" INTEGER NOT NULL DEFAULT 160,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "tenantId" TEXT NOT NULL,

    CONSTRAINT "ContentGuidelines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContentChangeSet" (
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

    CONSTRAINT "ContentChangeSet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContentDraft" (
    "id" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "key" TEXT,
    "action" "ContentDraftAction" NOT NULL,
    "nodeId" TEXT,
    "payload" JSONB NOT NULL,
    "baseUpdatedAt" TIMESTAMP(3),
    "status" "ContentDraftStatus" NOT NULL DEFAULT 'pending',
    "error" TEXT,
    "warnings" TEXT[],
    "appliedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "changeSetId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,

    CONSTRAINT "ContentDraft_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ContentGuidelines_tenantId_key" ON "ContentGuidelines"("tenantId");

-- CreateIndex
CREATE INDEX "ContentChangeSet_tenantId_status_createdAt_idx" ON "ContentChangeSet"("tenantId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "ContentDraft_changeSetId_position_idx" ON "ContentDraft"("changeSetId", "position");

-- CreateIndex
CREATE INDEX "ContentDraft_tenantId_idx" ON "ContentDraft"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "ContentDraft_changeSetId_key_key" ON "ContentDraft"("changeSetId", "key");

-- AddForeignKey
ALTER TABLE "ContentGuidelines" ADD CONSTRAINT "ContentGuidelines_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContentChangeSet" ADD CONSTRAINT "ContentChangeSet_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContentDraft" ADD CONSTRAINT "ContentDraft_changeSetId_fkey" FOREIGN KEY ("changeSetId") REFERENCES "ContentChangeSet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContentDraft" ADD CONSTRAINT "ContentDraft_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
