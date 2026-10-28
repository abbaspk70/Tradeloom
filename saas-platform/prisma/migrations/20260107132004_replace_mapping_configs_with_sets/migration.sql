/*
  Warnings:

  - You are about to drop the `mapping_configs` table. If the table is not empty, all the data it contains will be lost.

*/
-- DropForeignKey
ALTER TABLE "mapping_configs" DROP CONSTRAINT "mapping_configs_tenantId_fkey";

-- DropTable
DROP TABLE "mapping_configs";

-- CreateTable
CREATE TABLE "mapping_sets" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "resource_type" TEXT NOT NULL,
    "target_type" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "tenant_id" TEXT NOT NULL,

    CONSTRAINT "mapping_sets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "field_mappings" (
    "id" TEXT NOT NULL,
    "internal_field" TEXT NOT NULL,
    "external_field" TEXT NOT NULL,
    "transformer" TEXT NOT NULL,
    "config" JSONB,
    "position" INTEGER NOT NULL DEFAULT 0,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "mapping_set_id" TEXT NOT NULL,

    CONSTRAINT "field_mappings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "mapping_sets_tenant_id_idx" ON "mapping_sets"("tenant_id");

-- CreateIndex
CREATE INDEX "mapping_sets_tenant_id_provider_idx" ON "mapping_sets"("tenant_id", "provider");

-- CreateIndex
CREATE UNIQUE INDEX "mapping_sets_tenant_id_provider_resource_type_target_type_key" ON "mapping_sets"("tenant_id", "provider", "resource_type", "target_type");

-- CreateIndex
CREATE INDEX "field_mappings_mapping_set_id_idx" ON "field_mappings"("mapping_set_id");

-- CreateIndex
CREATE INDEX "field_mappings_mapping_set_id_position_idx" ON "field_mappings"("mapping_set_id", "position");

-- AddForeignKey
ALTER TABLE "mapping_sets" ADD CONSTRAINT "mapping_sets_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "field_mappings" ADD CONSTRAINT "field_mappings_mapping_set_id_fkey" FOREIGN KEY ("mapping_set_id") REFERENCES "mapping_sets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
