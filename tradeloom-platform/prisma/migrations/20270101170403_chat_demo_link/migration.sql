-- AlterEnum
ALTER TYPE "ChatChannel" ADD VALUE 'demo_link';

-- CreateTable
CREATE TABLE "ChatDemoLink" (
    "tenantId" TEXT NOT NULL,
    "secretHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "firstOpenedAt" TIMESTAMP(3),
    "lastOpenedAt" TIMESTAMP(3),

    CONSTRAINT "ChatDemoLink_pkey" PRIMARY KEY ("tenantId")
);

-- CreateTable
CREATE TABLE "ChatDemoInterest" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "message" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChatDemoInterest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ChatDemoLink_secretHash_key" ON "ChatDemoLink"("secretHash");

-- CreateIndex
CREATE INDEX "ChatDemoInterest_tenantId_createdAt_idx" ON "ChatDemoInterest"("tenantId", "createdAt");

-- AddForeignKey
ALTER TABLE "ChatDemoLink" ADD CONSTRAINT "ChatDemoLink_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatDemoInterest" ADD CONSTRAINT "ChatDemoInterest_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
