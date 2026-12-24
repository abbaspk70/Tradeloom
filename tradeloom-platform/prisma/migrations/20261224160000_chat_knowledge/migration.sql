-- CreateEnum
CREATE TYPE "ChatKnowledgeSource" AS ENUM ('service', 'location', 'business', 'trade_in');

-- CreateTable
CREATE TABLE "ChatKnowledge" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "sourceType" "ChatKnowledgeSource" NOT NULL,
    "sourceId" TEXT NOT NULL,
    "groupId" TEXT,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChatKnowledge_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ChatKnowledge_tenantId_groupId_idx" ON "ChatKnowledge"("tenantId", "groupId");

-- CreateIndex
CREATE UNIQUE INDEX "ChatKnowledge_tenantId_sourceType_sourceId_key" ON "ChatKnowledge"("tenantId", "sourceType", "sourceId");

-- AddForeignKey
ALTER TABLE "ChatKnowledge" ADD CONSTRAINT "ChatKnowledge_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

