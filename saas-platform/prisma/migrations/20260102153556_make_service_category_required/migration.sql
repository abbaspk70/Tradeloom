/*
  Warnings:

  - Made the column `categoryId` on table `services` required. This step will fail if there are existing NULL values in that column.

*/
-- First, create a default category for each tenant that has services without a category
INSERT INTO "service_categories" ("id", "name", "slug", "isActive", "position", "tenantId", "createdAt", "updatedAt")
SELECT
  gen_random_uuid(),
  'Uncategorized',
  'uncategorized',
  true,
  0,
  s."tenantId",
  NOW(),
  NOW()
FROM "services" s
WHERE s."categoryId" IS NULL
GROUP BY s."tenantId"
ON CONFLICT DO NOTHING;

-- Update services with NULL categoryId to use the default category
UPDATE "services" s
SET "categoryId" = (
  SELECT sc."id"
  FROM "service_categories" sc
  WHERE sc."tenantId" = s."tenantId" AND sc."slug" = 'uncategorized'
  LIMIT 1
)
WHERE s."categoryId" IS NULL;

-- DropForeignKey
ALTER TABLE "services" DROP CONSTRAINT "services_categoryId_fkey";

-- AlterTable
ALTER TABLE "services" ALTER COLUMN "categoryId" SET NOT NULL;

-- AddForeignKey
ALTER TABLE "services" ADD CONSTRAINT "services_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "service_categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;
