/*
  Add tenantId to junction tables for multi-tenant isolation.
  This migration:
  1. Adds tenantId column as nullable
  2. Populates tenantId from parent tables
  3. Makes tenantId NOT NULL
*/

-- Step 1: Add tenantId columns as nullable first
ALTER TABLE "attribute_values" ADD COLUMN "tenantId" TEXT;
ALTER TABLE "entity_attribute_values" ADD COLUMN "tenantId" TEXT;
ALTER TABLE "service_attribute_values" ADD COLUMN "tenantId" TEXT;
ALTER TABLE "service_entity_links" ADD COLUMN "tenantId" TEXT;
ALTER TABLE "service_variants" ADD COLUMN "tenantId" TEXT;

-- Step 2: Populate tenantId from parent tables

-- attribute_values gets tenantId from entity_attributes
UPDATE "attribute_values" av
SET "tenantId" = ea."tenantId"
FROM "entity_attributes" ea
WHERE av."attributeId" = ea."id";

-- entity_attribute_values gets tenantId from entities
UPDATE "entity_attribute_values" eav
SET "tenantId" = e."tenantId"
FROM "entities" e
WHERE eav."entityId" = e."id";

-- service_attribute_values gets tenantId from services
UPDATE "service_attribute_values" sav
SET "tenantId" = s."tenantId"
FROM "services" s
WHERE sav."serviceId" = s."id";

-- service_entity_links gets tenantId from services
UPDATE "service_entity_links" sel
SET "tenantId" = s."tenantId"
FROM "services" s
WHERE sel."serviceId" = s."id";

-- service_variants gets tenantId from services
UPDATE "service_variants" sv
SET "tenantId" = s."tenantId"
FROM "services" s
WHERE sv."serviceId" = s."id";

-- Step 3: Make tenantId NOT NULL
ALTER TABLE "attribute_values" ALTER COLUMN "tenantId" SET NOT NULL;
ALTER TABLE "entity_attribute_values" ALTER COLUMN "tenantId" SET NOT NULL;
ALTER TABLE "service_attribute_values" ALTER COLUMN "tenantId" SET NOT NULL;
ALTER TABLE "service_entity_links" ALTER COLUMN "tenantId" SET NOT NULL;
ALTER TABLE "service_variants" ALTER COLUMN "tenantId" SET NOT NULL;

-- CreateIndex
CREATE INDEX "attribute_values_tenantId_idx" ON "attribute_values"("tenantId");

-- CreateIndex
CREATE INDEX "entity_attribute_values_tenantId_idx" ON "entity_attribute_values"("tenantId");

-- CreateIndex
CREATE INDEX "service_attribute_values_tenantId_idx" ON "service_attribute_values"("tenantId");

-- CreateIndex
CREATE INDEX "service_entity_links_tenantId_idx" ON "service_entity_links"("tenantId");

-- CreateIndex
CREATE INDEX "service_variants_tenantId_idx" ON "service_variants"("tenantId");

-- AddForeignKey
ALTER TABLE "attribute_values" ADD CONSTRAINT "attribute_values_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entity_attribute_values" ADD CONSTRAINT "entity_attribute_values_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_attribute_values" ADD CONSTRAINT "service_attribute_values_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_entity_links" ADD CONSTRAINT "service_entity_links_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_variants" ADD CONSTRAINT "service_variants_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
