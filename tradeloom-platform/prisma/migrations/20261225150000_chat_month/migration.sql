-- The chat's statistics per month (docs/design/chatbot.md § 7) and when a lead was first contacted
ALTER TABLE "ChatLead" ADD COLUMN "contactedAt" TIMESTAMP(3);

CREATE TABLE "ChatMonth" (
    "tenantId" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "conversations" INTEGER NOT NULL DEFAULT 0,
    "notAnswered" INTEGER NOT NULL DEFAULT 0,
    "handedOff" INTEGER NOT NULL DEFAULT 0,
    "overAllowance" INTEGER NOT NULL DEFAULT 0,
    "leads" INTEGER NOT NULL DEFAULT 0,
    "leadsContacted" INTEGER NOT NULL DEFAULT 0,
    "alertedPercent" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ChatMonth_pkey" PRIMARY KEY ("tenantId","month")
);

CREATE INDEX "ChatMonth_month_idx" ON "ChatMonth"("month");

ALTER TABLE "ChatMonth" ADD CONSTRAINT "ChatMonth_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
