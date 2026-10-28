/*
  Warnings:

  - You are about to drop the `service_attribute_values` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `service_attributes` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `service_categories` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `service_entity_links` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `service_variants` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `services` table. If the table is not empty, all the data it contains will be lost.

*/
-- DropForeignKey
ALTER TABLE "service_attribute_values" DROP CONSTRAINT "service_attribute_values_attributeId_fkey";

-- DropForeignKey
ALTER TABLE "service_attribute_values" DROP CONSTRAINT "service_attribute_values_serviceId_fkey";

-- DropForeignKey
ALTER TABLE "service_attribute_values" DROP CONSTRAINT "service_attribute_values_tenantId_fkey";

-- DropForeignKey
ALTER TABLE "service_attributes" DROP CONSTRAINT "service_attributes_tenantId_fkey";

-- DropForeignKey
ALTER TABLE "service_categories" DROP CONSTRAINT "service_categories_tenantId_fkey";

-- DropForeignKey
ALTER TABLE "service_entity_links" DROP CONSTRAINT "service_entity_links_entityId_fkey";

-- DropForeignKey
ALTER TABLE "service_entity_links" DROP CONSTRAINT "service_entity_links_serviceId_fkey";

-- DropForeignKey
ALTER TABLE "service_entity_links" DROP CONSTRAINT "service_entity_links_tenantId_fkey";

-- DropForeignKey
ALTER TABLE "service_variants" DROP CONSTRAINT "service_variants_serviceId_fkey";

-- DropForeignKey
ALTER TABLE "service_variants" DROP CONSTRAINT "service_variants_tenantId_fkey";

-- DropForeignKey
ALTER TABLE "services" DROP CONSTRAINT "services_categoryId_fkey";

-- DropForeignKey
ALTER TABLE "services" DROP CONSTRAINT "services_tenantId_fkey";

-- DropTable
DROP TABLE "service_attribute_values";

-- DropTable
DROP TABLE "service_attributes";

-- DropTable
DROP TABLE "service_categories";

-- DropTable
DROP TABLE "service_entity_links";

-- DropTable
DROP TABLE "service_variants";

-- DropTable
DROP TABLE "services";
