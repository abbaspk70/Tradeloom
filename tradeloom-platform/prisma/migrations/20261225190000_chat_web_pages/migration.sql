-- AlterEnum
ALTER TYPE "ChatKnowledgeSource" ADD VALUE 'web_page';

-- CreateEnum
CREATE TYPE "ChatWebPageStatus" AS ENUM ('waiting', 'read', 'failed');

-- CreateTable
CREATE TABLE "ChatWebPage" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "included" BOOLEAN NOT NULL DEFAULT true,
    "status" "ChatWebPageStatus" NOT NULL DEFAULT 'waiting',
    "title" TEXT,
    "text" TEXT,
    "error" TEXT,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChatWebPage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ChatWebPage_readAt_idx" ON "ChatWebPage"("readAt");

-- CreateIndex
CREATE UNIQUE INDEX "ChatWebPage_tenantId_url_key" ON "ChatWebPage"("tenantId", "url");

-- AddForeignKey
ALTER TABLE "ChatWebPage" ADD CONSTRAINT "ChatWebPage_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
