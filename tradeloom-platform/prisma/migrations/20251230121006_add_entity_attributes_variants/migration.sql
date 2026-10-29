-- CreateEnum
CREATE TYPE "AttributeDataType" AS ENUM ('STRING', 'NUMBER', 'BOOLEAN', 'ENUM');

-- CreateTable
CREATE TABLE "entity_attributes" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "dataType" "AttributeDataType" NOT NULL DEFAULT 'STRING',
    "unit" TEXT,
    "isFilterable" BOOLEAN NOT NULL DEFAULT true,
    "isTradeinKey" BOOLEAN NOT NULL DEFAULT false,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "tenantId" TEXT NOT NULL,

    CONSTRAINT "entity_attributes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attribute_values" (
    "id" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "meta" JSONB,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "attributeId" TEXT NOT NULL,

    CONSTRAINT "attribute_values_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "entity_variants" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "entityId" TEXT NOT NULL,

    CONSTRAINT "entity_variants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "entity_variant_attributes" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "entityVariantId" TEXT NOT NULL,
    "attributeId" TEXT NOT NULL,
    "attributeValueId" TEXT NOT NULL,

    CONSTRAINT "entity_variant_attributes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "entity_attributes_tenantId_idx" ON "entity_attributes"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "entity_attributes_tenantId_key_key" ON "entity_attributes"("tenantId", "key");

-- CreateIndex
CREATE INDEX "attribute_values_attributeId_idx" ON "attribute_values"("attributeId");

-- CreateIndex
CREATE UNIQUE INDEX "attribute_values_attributeId_value_key" ON "attribute_values"("attributeId", "value");

-- CreateIndex
CREATE INDEX "entity_variants_entityId_idx" ON "entity_variants"("entityId");

-- CreateIndex
CREATE UNIQUE INDEX "entity_variants_entityId_slug_key" ON "entity_variants"("entityId", "slug");

-- CreateIndex
CREATE INDEX "entity_variant_attributes_entityVariantId_idx" ON "entity_variant_attributes"("entityVariantId");

-- CreateIndex
CREATE INDEX "entity_variant_attributes_attributeId_idx" ON "entity_variant_attributes"("attributeId");

-- CreateIndex
CREATE INDEX "entity_variant_attributes_attributeValueId_idx" ON "entity_variant_attributes"("attributeValueId");

-- CreateIndex
CREATE UNIQUE INDEX "entity_variant_attributes_entityVariantId_attributeId_key" ON "entity_variant_attributes"("entityVariantId", "attributeId");

-- AddForeignKey
ALTER TABLE "entity_attributes" ADD CONSTRAINT "entity_attributes_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attribute_values" ADD CONSTRAINT "attribute_values_attributeId_fkey" FOREIGN KEY ("attributeId") REFERENCES "entity_attributes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entity_variants" ADD CONSTRAINT "entity_variants_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "entities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entity_variant_attributes" ADD CONSTRAINT "entity_variant_attributes_entityVariantId_fkey" FOREIGN KEY ("entityVariantId") REFERENCES "entity_variants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entity_variant_attributes" ADD CONSTRAINT "entity_variant_attributes_attributeId_fkey" FOREIGN KEY ("attributeId") REFERENCES "entity_attributes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entity_variant_attributes" ADD CONSTRAINT "entity_variant_attributes_attributeValueId_fkey" FOREIGN KEY ("attributeValueId") REFERENCES "attribute_values"("id") ON DELETE CASCADE ON UPDATE CASCADE;
