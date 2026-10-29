/*
  Warnings:

  - A unique constraint covering the columns `[tenant_id,provider,resource_type,target_type,target_subtype]` on the table `mapping_sets` will be added. If there are existing duplicate values, this will fail.

*/
-- DropIndex
DROP INDEX "mapping_sets_tenant_id_provider_resource_type_target_type_key";

-- AlterTable
ALTER TABLE "mapping_sets" ADD COLUMN     "target_subtype" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "mapping_sets_tenant_id_provider_resource_type_target_type_t_key" ON "mapping_sets"("tenant_id", "provider", "resource_type", "target_type", "target_subtype");
