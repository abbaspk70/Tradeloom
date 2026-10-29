/*
  Warnings:

  - A unique constraint covering the columns `[tenantId,key]` on the table `service_templates` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[tenantId,slug]` on the table `service_templates` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `tenantId` to the `service_templates` table without a default value. This is not possible if the table is not empty.

*/
-- DropIndex
DROP INDEX "service_templates_key_key";

-- DropIndex
DROP INDEX "service_templates_slug_key";

-- AlterTable
ALTER TABLE "service_templates" ADD COLUMN     "tenantId" TEXT NOT NULL;

-- CreateIndex
CREATE INDEX "service_templates_tenantId_idx" ON "service_templates"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "service_templates_tenantId_key_key" ON "service_templates"("tenantId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "service_templates_tenantId_slug_key" ON "service_templates"("tenantId", "slug");

-- AddForeignKey
ALTER TABLE "service_templates" ADD CONSTRAINT "service_templates_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
