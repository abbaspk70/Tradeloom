/*
  Warnings:

  - You are about to drop the column `created_at` on the `collection_rule_overrides` table. All the data in the column will be lost.
  - You are about to drop the column `is_active` on the `collection_rule_overrides` table. All the data in the column will be lost.
  - You are about to drop the column `match_policy` on the `collection_rule_overrides` table. All the data in the column will be lost.
  - You are about to drop the column `sync_resource_id` on the `collection_rule_overrides` table. All the data in the column will be lost.
  - You are about to drop the column `tenant_id` on the `collection_rule_overrides` table. All the data in the column will be lost.
  - You are about to drop the column `updated_at` on the `collection_rule_overrides` table. All the data in the column will be lost.
  - You are about to drop the column `created_at` on the `collection_rule_set_templates` table. All the data in the column will be lost.
  - You are about to drop the column `is_active` on the `collection_rule_set_templates` table. All the data in the column will be lost.
  - You are about to drop the column `match_policy` on the `collection_rule_set_templates` table. All the data in the column will be lost.
  - You are about to drop the column `resource_type` on the `collection_rule_set_templates` table. All the data in the column will be lost.
  - You are about to drop the column `resource_type_key` on the `collection_rule_set_templates` table. All the data in the column will be lost.
  - You are about to drop the column `tenant_id` on the `collection_rule_set_templates` table. All the data in the column will be lost.
  - You are about to drop the column `updated_at` on the `collection_rule_set_templates` table. All the data in the column will be lost.
  - You are about to drop the column `created_at` on the `field_mappings` table. All the data in the column will be lost.
  - You are about to drop the column `external_field` on the `field_mappings` table. All the data in the column will be lost.
  - You are about to drop the column `internal_field` on the `field_mappings` table. All the data in the column will be lost.
  - You are about to drop the column `mapping_set_id` on the `field_mappings` table. All the data in the column will be lost.
  - You are about to drop the column `updated_at` on the `field_mappings` table. All the data in the column will be lost.
  - You are about to drop the column `created_at` on the `mapping_sets` table. All the data in the column will be lost.
  - You are about to drop the column `is_active` on the `mapping_sets` table. All the data in the column will be lost.
  - You are about to drop the column `resource_type` on the `mapping_sets` table. All the data in the column will be lost.
  - You are about to drop the column `target_subtype` on the `mapping_sets` table. All the data in the column will be lost.
  - You are about to drop the column `target_type` on the `mapping_sets` table. All the data in the column will be lost.
  - You are about to drop the column `tenant_id` on the `mapping_sets` table. All the data in the column will be lost.
  - You are about to drop the column `updated_at` on the `mapping_sets` table. All the data in the column will be lost.
  - You are about to drop the column `node_type_id` on the `nodes` table. All the data in the column will be lost.
  - You are about to drop the column `created_at` on the `sync_target_configs` table. All the data in the column will be lost.
  - You are about to drop the column `resource_type` on the `sync_target_configs` table. All the data in the column will be lost.
  - You are about to drop the column `resource_type_key` on the `sync_target_configs` table. All the data in the column will be lost.
  - You are about to drop the column `target_type` on the `sync_target_configs` table. All the data in the column will be lost.
  - You are about to drop the column `template_suffix` on the `sync_target_configs` table. All the data in the column will be lost.
  - You are about to drop the column `tenant_id` on the `sync_target_configs` table. All the data in the column will be lost.
  - You are about to drop the column `updated_at` on the `sync_target_configs` table. All the data in the column will be lost.
  - A unique constraint covering the columns `[tenantId,provider,syncResourceId]` on the table `collection_rule_overrides` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[tenantId,provider,resourceType,resourceTypeKey]` on the table `collection_rule_set_templates` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[tenantId,provider,resourceType,targetType,targetSubtype]` on the table `mapping_sets` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[tenantId,provider,resourceType,resourceTypeKey,targetType]` on the table `sync_target_configs` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `syncResourceId` to the `collection_rule_overrides` table without a default value. This is not possible if the table is not empty.
  - Added the required column `tenantId` to the `collection_rule_overrides` table without a default value. This is not possible if the table is not empty.
  - Added the required column `updatedAt` to the `collection_rule_overrides` table without a default value. This is not possible if the table is not empty.
  - Added the required column `matchPolicy` to the `collection_rule_set_templates` table without a default value. This is not possible if the table is not empty.
  - Added the required column `resourceType` to the `collection_rule_set_templates` table without a default value. This is not possible if the table is not empty.
  - Added the required column `resourceTypeKey` to the `collection_rule_set_templates` table without a default value. This is not possible if the table is not empty.
  - Added the required column `tenantId` to the `collection_rule_set_templates` table without a default value. This is not possible if the table is not empty.
  - Added the required column `updatedAt` to the `collection_rule_set_templates` table without a default value. This is not possible if the table is not empty.
  - Added the required column `externalField` to the `field_mappings` table without a default value. This is not possible if the table is not empty.
  - Added the required column `internalField` to the `field_mappings` table without a default value. This is not possible if the table is not empty.
  - Added the required column `mappingSetId` to the `field_mappings` table without a default value. This is not possible if the table is not empty.
  - Added the required column `updatedAt` to the `field_mappings` table without a default value. This is not possible if the table is not empty.
  - Added the required column `resourceType` to the `mapping_sets` table without a default value. This is not possible if the table is not empty.
  - Added the required column `targetType` to the `mapping_sets` table without a default value. This is not possible if the table is not empty.
  - Added the required column `tenantId` to the `mapping_sets` table without a default value. This is not possible if the table is not empty.
  - Added the required column `updatedAt` to the `mapping_sets` table without a default value. This is not possible if the table is not empty.
  - Added the required column `resourceType` to the `sync_target_configs` table without a default value. This is not possible if the table is not empty.
  - Added the required column `resourceTypeKey` to the `sync_target_configs` table without a default value. This is not possible if the table is not empty.
  - Added the required column `targetType` to the `sync_target_configs` table without a default value. This is not possible if the table is not empty.
  - Added the required column `tenantId` to the `sync_target_configs` table without a default value. This is not possible if the table is not empty.
  - Added the required column `updatedAt` to the `sync_target_configs` table without a default value. This is not possible if the table is not empty.

*/
-- DropForeignKey
ALTER TABLE "collection_rule_overrides" DROP CONSTRAINT "collection_rule_overrides_sync_resource_id_fkey";

-- DropForeignKey
ALTER TABLE "collection_rule_overrides" DROP CONSTRAINT "collection_rule_overrides_tenant_id_fkey";

-- DropForeignKey
ALTER TABLE "collection_rule_set_templates" DROP CONSTRAINT "collection_rule_set_templates_tenant_id_fkey";

-- DropForeignKey
ALTER TABLE "field_mappings" DROP CONSTRAINT "field_mappings_mapping_set_id_fkey";

-- DropForeignKey
ALTER TABLE "mapping_sets" DROP CONSTRAINT "mapping_sets_tenant_id_fkey";

-- DropForeignKey
ALTER TABLE "nodes" DROP CONSTRAINT "nodes_node_type_id_fkey";

-- DropForeignKey
ALTER TABLE "sync_target_configs" DROP CONSTRAINT "sync_target_configs_tenant_id_fkey";

-- DropIndex
DROP INDEX "collection_rule_overrides_sync_resource_id_idx";

-- DropIndex
DROP INDEX "collection_rule_overrides_tenant_id_idx";

-- DropIndex
DROP INDEX "collection_rule_overrides_tenant_id_provider_sync_resource__key";

-- DropIndex
DROP INDEX "collection_rule_set_templates_tenant_id_idx";

-- DropIndex
DROP INDEX "collection_rule_set_templates_tenant_id_provider_idx";

-- DropIndex
DROP INDEX "collection_rule_set_templates_tenant_id_provider_resource_t_key";

-- DropIndex
DROP INDEX "field_mappings_mapping_set_id_idx";

-- DropIndex
DROP INDEX "field_mappings_mapping_set_id_position_idx";

-- DropIndex
DROP INDEX "mapping_sets_tenant_id_idx";

-- DropIndex
DROP INDEX "mapping_sets_tenant_id_provider_idx";

-- DropIndex
DROP INDEX "mapping_sets_tenant_id_provider_resource_type_target_type_t_key";

-- DropIndex
DROP INDEX "nodes_tenantId_node_type_id_idx";

-- DropIndex
DROP INDEX "sync_target_configs_tenant_id_idx";

-- DropIndex
DROP INDEX "sync_target_configs_tenant_id_provider_idx";

-- DropIndex
DROP INDEX "sync_target_configs_tenant_id_provider_resource_type_idx";

-- DropIndex
DROP INDEX "sync_target_configs_tenant_id_provider_resource_type_resour_key";

-- AlterTable
ALTER TABLE "collection_rule_overrides" DROP COLUMN "created_at",
DROP COLUMN "is_active",
DROP COLUMN "match_policy",
DROP COLUMN "sync_resource_id",
DROP COLUMN "tenant_id",
DROP COLUMN "updated_at",
ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "isActive" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "matchPolicy" TEXT,
ADD COLUMN     "syncResourceId" TEXT NOT NULL,
ADD COLUMN     "tenantId" TEXT NOT NULL,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL;

-- AlterTable
ALTER TABLE "collection_rule_set_templates" DROP COLUMN "created_at",
DROP COLUMN "is_active",
DROP COLUMN "match_policy",
DROP COLUMN "resource_type",
DROP COLUMN "resource_type_key",
DROP COLUMN "tenant_id",
DROP COLUMN "updated_at",
ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "isActive" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "matchPolicy" TEXT NOT NULL,
ADD COLUMN     "resourceType" TEXT NOT NULL,
ADD COLUMN     "resourceTypeKey" TEXT NOT NULL,
ADD COLUMN     "tenantId" TEXT NOT NULL,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL;

-- AlterTable
ALTER TABLE "field_mappings" DROP COLUMN "created_at",
DROP COLUMN "external_field",
DROP COLUMN "internal_field",
DROP COLUMN "mapping_set_id",
DROP COLUMN "updated_at",
ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "externalField" TEXT NOT NULL,
ADD COLUMN     "internalField" TEXT NOT NULL,
ADD COLUMN     "mappingSetId" TEXT NOT NULL,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL;

-- AlterTable
ALTER TABLE "mapping_sets" DROP COLUMN "created_at",
DROP COLUMN "is_active",
DROP COLUMN "resource_type",
DROP COLUMN "target_subtype",
DROP COLUMN "target_type",
DROP COLUMN "tenant_id",
DROP COLUMN "updated_at",
ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "isActive" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "resourceType" TEXT NOT NULL,
ADD COLUMN     "targetSubtype" TEXT,
ADD COLUMN     "targetType" TEXT NOT NULL,
ADD COLUMN     "tenantId" TEXT NOT NULL,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL;

-- AlterTable
ALTER TABLE "nodes" DROP COLUMN "node_type_id",
ADD COLUMN     "nodeTypeId" TEXT;

-- AlterTable
ALTER TABLE "sync_target_configs" DROP COLUMN "created_at",
DROP COLUMN "resource_type",
DROP COLUMN "resource_type_key",
DROP COLUMN "target_type",
DROP COLUMN "template_suffix",
DROP COLUMN "tenant_id",
DROP COLUMN "updated_at",
ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "resourceType" TEXT NOT NULL,
ADD COLUMN     "resourceTypeKey" TEXT NOT NULL,
ADD COLUMN     "targetType" TEXT NOT NULL,
ADD COLUMN     "templateSuffix" TEXT,
ADD COLUMN     "tenantId" TEXT NOT NULL,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL;

-- CreateIndex
CREATE INDEX "collection_rule_overrides_tenantId_idx" ON "collection_rule_overrides"("tenantId");

-- CreateIndex
CREATE INDEX "collection_rule_overrides_syncResourceId_idx" ON "collection_rule_overrides"("syncResourceId");

-- CreateIndex
CREATE UNIQUE INDEX "collection_rule_overrides_tenantId_provider_syncResourceId_key" ON "collection_rule_overrides"("tenantId", "provider", "syncResourceId");

-- CreateIndex
CREATE INDEX "collection_rule_set_templates_tenantId_idx" ON "collection_rule_set_templates"("tenantId");

-- CreateIndex
CREATE INDEX "collection_rule_set_templates_tenantId_provider_idx" ON "collection_rule_set_templates"("tenantId", "provider");

-- CreateIndex
CREATE UNIQUE INDEX "collection_rule_set_templates_tenantId_provider_resourceTyp_key" ON "collection_rule_set_templates"("tenantId", "provider", "resourceType", "resourceTypeKey");

-- CreateIndex
CREATE INDEX "field_mappings_mappingSetId_idx" ON "field_mappings"("mappingSetId");

-- CreateIndex
CREATE INDEX "field_mappings_mappingSetId_position_idx" ON "field_mappings"("mappingSetId", "position");

-- CreateIndex
CREATE INDEX "mapping_sets_tenantId_idx" ON "mapping_sets"("tenantId");

-- CreateIndex
CREATE INDEX "mapping_sets_tenantId_provider_idx" ON "mapping_sets"("tenantId", "provider");

-- CreateIndex
CREATE UNIQUE INDEX "mapping_sets_tenantId_provider_resourceType_targetType_targ_key" ON "mapping_sets"("tenantId", "provider", "resourceType", "targetType", "targetSubtype");

-- CreateIndex
CREATE INDEX "nodes_tenantId_nodeTypeId_idx" ON "nodes"("tenantId", "nodeTypeId");

-- CreateIndex
CREATE INDEX "sync_target_configs_tenantId_idx" ON "sync_target_configs"("tenantId");

-- CreateIndex
CREATE INDEX "sync_target_configs_tenantId_provider_idx" ON "sync_target_configs"("tenantId", "provider");

-- CreateIndex
CREATE INDEX "sync_target_configs_tenantId_provider_resourceType_idx" ON "sync_target_configs"("tenantId", "provider", "resourceType");

-- CreateIndex
CREATE UNIQUE INDEX "sync_target_configs_tenantId_provider_resourceType_resource_key" ON "sync_target_configs"("tenantId", "provider", "resourceType", "resourceTypeKey", "targetType");

-- AddForeignKey
ALTER TABLE "nodes" ADD CONSTRAINT "nodes_nodeTypeId_fkey" FOREIGN KEY ("nodeTypeId") REFERENCES "node_types"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mapping_sets" ADD CONSTRAINT "mapping_sets_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "field_mappings" ADD CONSTRAINT "field_mappings_mappingSetId_fkey" FOREIGN KEY ("mappingSetId") REFERENCES "mapping_sets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sync_target_configs" ADD CONSTRAINT "sync_target_configs_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "collection_rule_set_templates" ADD CONSTRAINT "collection_rule_set_templates_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "collection_rule_overrides" ADD CONSTRAINT "collection_rule_overrides_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "collection_rule_overrides" ADD CONSTRAINT "collection_rule_overrides_syncResourceId_fkey" FOREIGN KEY ("syncResourceId") REFERENCES "sync_resources"("id") ON DELETE CASCADE ON UPDATE CASCADE;
