-- A chat-only shop's price list read from a link (docs/design/chatbot.md L6)
CREATE TYPE "ChatPriceListStatus" AS ENUM ('waiting', 'read', 'failed', 'held');

CREATE TABLE "ChatPriceList" (
    "tenantId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "status" "ChatPriceListStatus" NOT NULL DEFAULT 'waiting',
    "problem" JSONB,
    "created" INTEGER NOT NULL DEFAULT 0,
    "updated" INTEGER NOT NULL DEFAULT 0,
    "unchanged" INTEGER NOT NULL DEFAULT 0,
    "removed" INTEGER NOT NULL DEFAULT 0,
    "failures" INTEGER NOT NULL DEFAULT 0,
    "alerted" BOOLEAN NOT NULL DEFAULT false,
    "readAt" TIMESTAMP(3),
    "appliedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChatPriceList_pkey" PRIMARY KEY ("tenantId")
);

ALTER TABLE "ChatPriceList" ADD CONSTRAINT "ChatPriceList_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
