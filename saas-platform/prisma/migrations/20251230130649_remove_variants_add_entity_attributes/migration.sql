/*
  Warnings:

  - You are about to drop the `entity_variant_attributes` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `entity_variants` table. If the table is not empty, all the data it contains will be lost.

*/
-- DropForeignKey
ALTER TABLE "entity_variant_attributes" DROP CONSTRAINT "entity_variant_attributes_attributeId_fkey";

-- DropForeignKey
ALTER TABLE "entity_variant_attributes" DROP CONSTRAINT "entity_variant_attributes_attributeValueId_fkey";

-- DropForeignKey
ALTER TABLE "entity_variant_attributes" DROP CONSTRAINT "entity_variant_attributes_entityVariantId_fkey";

-- DropForeignKey
ALTER TABLE "entity_variants" DROP CONSTRAINT "entity_variants_entityId_fkey";

-- DropTable
DROP TABLE "entity_variant_attributes";

-- DropTable
DROP TABLE "entity_variants";

-- CreateTable
CREATE TABLE "entity_attribute_values" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "entityId" TEXT NOT NULL,
    "attributeValueId" TEXT NOT NULL,

    CONSTRAINT "entity_attribute_values_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "entity_attribute_values_entityId_idx" ON "entity_attribute_values"("entityId");

-- CreateIndex
CREATE INDEX "entity_attribute_values_attributeValueId_idx" ON "entity_attribute_values"("attributeValueId");

-- CreateIndex
CREATE UNIQUE INDEX "entity_attribute_values_entityId_attributeValueId_key" ON "entity_attribute_values"("entityId", "attributeValueId");

-- AddForeignKey
ALTER TABLE "entity_attribute_values" ADD CONSTRAINT "entity_attribute_values_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "entities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entity_attribute_values" ADD CONSTRAINT "entity_attribute_values_attributeValueId_fkey" FOREIGN KEY ("attributeValueId") REFERENCES "attribute_values"("id") ON DELETE CASCADE ON UPDATE CASCADE;
