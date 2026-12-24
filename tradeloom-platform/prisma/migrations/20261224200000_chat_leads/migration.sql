-- CreateEnum
CREATE TYPE "ChatLeadStatus" AS ENUM ('new', 'contacted', 'closed');

-- AlterTable
ALTER TABLE "ChatConversation" ADD COLUMN     "handOffReason" TEXT;

-- CreateTable
CREATE TABLE "ChatLead" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "question" TEXT NOT NULL,
    "reason" TEXT,
    "status" "ChatLeadStatus" NOT NULL DEFAULT 'new',
    "statusChangedAt" TIMESTAMP(3),
    "statusChangedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChatLead_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ChatLead_tenantId_status_createdAt_idx" ON "ChatLead"("tenantId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "ChatLead_conversationId_idx" ON "ChatLead"("conversationId");

-- AddForeignKey
ALTER TABLE "ChatLead" ADD CONSTRAINT "ChatLead_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatLead" ADD CONSTRAINT "ChatLead_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "ChatConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

