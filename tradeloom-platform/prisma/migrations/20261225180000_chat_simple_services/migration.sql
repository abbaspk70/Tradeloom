-- A chat-only shop's own services with prices (docs/design/chatbot.md § 2, step 4a)
ALTER TYPE "ChatKnowledgeSource" ADD VALUE 'chat_service';

CREATE TABLE "ChatSimpleService" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "price" DECIMAL(10,2),
    "priceIsFrom" BOOLEAN NOT NULL DEFAULT false,
    "duration" TEXT,
    "description" TEXT,
    "link" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChatSimpleService_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ChatSimpleService_tenantId_createdAt_idx" ON "ChatSimpleService"("tenantId", "createdAt");

ALTER TABLE "ChatSimpleService" ADD CONSTRAINT "ChatSimpleService_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
