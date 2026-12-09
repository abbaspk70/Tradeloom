-- CreateEnum
CREATE TYPE "TradeInDraftAction" AS ENUM ('setTradeInPrices');

-- CreateTable
CREATE TABLE "TradeInChangeSet" (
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

    CONSTRAINT "TradeInChangeSet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TradeInDraft" (
    "id" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "action" "TradeInDraftAction" NOT NULL,
    "targetId" TEXT NOT NULL,
    "before" JSONB NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "ContentDraftStatus" NOT NULL DEFAULT 'pending',
    "error" TEXT,
    "warnings" TEXT[],
    "appliedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "changeSetId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,

    CONSTRAINT "TradeInDraft_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TradeInChangeSet_tenantId_status_createdAt_idx" ON "TradeInChangeSet"("tenantId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "TradeInDraft_changeSetId_position_idx" ON "TradeInDraft"("changeSetId", "position");

-- CreateIndex
CREATE INDEX "TradeInDraft_tenantId_idx" ON "TradeInDraft"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "TradeInDraft_changeSetId_action_targetId_key" ON "TradeInDraft"("changeSetId", "action", "targetId");

-- AddForeignKey
ALTER TABLE "TradeInChangeSet" ADD CONSTRAINT "TradeInChangeSet_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TradeInDraft" ADD CONSTRAINT "TradeInDraft_changeSetId_fkey" FOREIGN KEY ("changeSetId") REFERENCES "TradeInChangeSet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TradeInDraft" ADD CONSTRAINT "TradeInDraft_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

