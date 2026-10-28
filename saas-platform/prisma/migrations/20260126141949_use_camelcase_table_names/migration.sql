/*
  Warnings:

  - You are about to drop the `attribute_values` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `collection_rule_overrides` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `collection_rule_set_templates` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `entities` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `entity_attribute_values` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `entity_attributes` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `entity_entity_variants` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `entity_types` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `entity_variants` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `external_connections` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `field_mappings` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `integration_logs` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `mapping_sets` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `node_groups` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `node_types` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `nodes` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `password_reset_tokens` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `refresh_tokens` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `service_templates` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `services` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `sync_jobs` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `sync_resources` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `sync_target_configs` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `tenants` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `users` table. If the table is not empty, all the data it contains will be lost.

*/
-- DropForeignKey
ALTER TABLE "attribute_values" DROP CONSTRAINT "attribute_values_attributeId_fkey";

-- DropForeignKey
ALTER TABLE "attribute_values" DROP CONSTRAINT "attribute_values_tenantId_fkey";

-- DropForeignKey
ALTER TABLE "collection_rule_overrides" DROP CONSTRAINT "collection_rule_overrides_syncResourceId_fkey";

-- DropForeignKey
ALTER TABLE "collection_rule_overrides" DROP CONSTRAINT "collection_rule_overrides_tenantId_fkey";

-- DropForeignKey
ALTER TABLE "collection_rule_set_templates" DROP CONSTRAINT "collection_rule_set_templates_tenantId_fkey";

-- DropForeignKey
ALTER TABLE "entities" DROP CONSTRAINT "entities_entityTypeId_fkey";

-- DropForeignKey
ALTER TABLE "entities" DROP CONSTRAINT "entities_parentId_fkey";

-- DropForeignKey
ALTER TABLE "entities" DROP CONSTRAINT "entities_tenantId_fkey";

-- DropForeignKey
ALTER TABLE "entity_attribute_values" DROP CONSTRAINT "entity_attribute_values_attributeValueId_fkey";

-- DropForeignKey
ALTER TABLE "entity_attribute_values" DROP CONSTRAINT "entity_attribute_values_entityId_fkey";

-- DropForeignKey
ALTER TABLE "entity_attribute_values" DROP CONSTRAINT "entity_attribute_values_tenantId_fkey";

-- DropForeignKey
ALTER TABLE "entity_attributes" DROP CONSTRAINT "entity_attributes_tenantId_fkey";

-- DropForeignKey
ALTER TABLE "entity_entity_variants" DROP CONSTRAINT "entity_entity_variants_entityId_fkey";

-- DropForeignKey
ALTER TABLE "entity_entity_variants" DROP CONSTRAINT "entity_entity_variants_entityVariantId_fkey";

-- DropForeignKey
ALTER TABLE "entity_entity_variants" DROP CONSTRAINT "entity_entity_variants_tenantId_fkey";

-- DropForeignKey
ALTER TABLE "entity_types" DROP CONSTRAINT "entity_types_tenantId_fkey";

-- DropForeignKey
ALTER TABLE "entity_variants" DROP CONSTRAINT "entity_variants_tenantId_fkey";

-- DropForeignKey
ALTER TABLE "external_connections" DROP CONSTRAINT "external_connections_tenantId_fkey";

-- DropForeignKey
ALTER TABLE "field_mappings" DROP CONSTRAINT "field_mappings_mappingSetId_fkey";

-- DropForeignKey
ALTER TABLE "integration_logs" DROP CONSTRAINT "integration_logs_tenantId_fkey";

-- DropForeignKey
ALTER TABLE "mapping_sets" DROP CONSTRAINT "mapping_sets_tenantId_fkey";

-- DropForeignKey
ALTER TABLE "node_groups" DROP CONSTRAINT "node_groups_tenantId_fkey";

-- DropForeignKey
ALTER TABLE "node_types" DROP CONSTRAINT "node_types_tenantId_fkey";

-- DropForeignKey
ALTER TABLE "nodes" DROP CONSTRAINT "nodes_entityId_fkey";

-- DropForeignKey
ALTER TABLE "nodes" DROP CONSTRAINT "nodes_nodeGroupId_fkey";

-- DropForeignKey
ALTER TABLE "nodes" DROP CONSTRAINT "nodes_nodeTypeId_fkey";

-- DropForeignKey
ALTER TABLE "nodes" DROP CONSTRAINT "nodes_parentId_fkey";

-- DropForeignKey
ALTER TABLE "nodes" DROP CONSTRAINT "nodes_tenantId_fkey";

-- DropForeignKey
ALTER TABLE "password_reset_tokens" DROP CONSTRAINT "password_reset_tokens_userId_fkey";

-- DropForeignKey
ALTER TABLE "refresh_tokens" DROP CONSTRAINT "refresh_tokens_userId_fkey";

-- DropForeignKey
ALTER TABLE "service_templates" DROP CONSTRAINT "service_templates_tenantId_fkey";

-- DropForeignKey
ALTER TABLE "services" DROP CONSTRAINT "services_entityId_fkey";

-- DropForeignKey
ALTER TABLE "services" DROP CONSTRAINT "services_entityVariantId_fkey";

-- DropForeignKey
ALTER TABLE "services" DROP CONSTRAINT "services_serviceTemplateId_fkey";

-- DropForeignKey
ALTER TABLE "services" DROP CONSTRAINT "services_tenantId_fkey";

-- DropForeignKey
ALTER TABLE "sync_jobs" DROP CONSTRAINT "sync_jobs_tenantId_fkey";

-- DropForeignKey
ALTER TABLE "sync_resources" DROP CONSTRAINT "sync_resources_tenantId_fkey";

-- DropForeignKey
ALTER TABLE "sync_target_configs" DROP CONSTRAINT "sync_target_configs_tenantId_fkey";

-- DropForeignKey
ALTER TABLE "users" DROP CONSTRAINT "users_tenantId_fkey";

-- DropTable
DROP TABLE "attribute_values";

-- DropTable
DROP TABLE "collection_rule_overrides";

-- DropTable
DROP TABLE "collection_rule_set_templates";

-- DropTable
DROP TABLE "entities";

-- DropTable
DROP TABLE "entity_attribute_values";

-- DropTable
DROP TABLE "entity_attributes";

-- DropTable
DROP TABLE "entity_entity_variants";

-- DropTable
DROP TABLE "entity_types";

-- DropTable
DROP TABLE "entity_variants";

-- DropTable
DROP TABLE "external_connections";

-- DropTable
DROP TABLE "field_mappings";

-- DropTable
DROP TABLE "integration_logs";

-- DropTable
DROP TABLE "mapping_sets";

-- DropTable
DROP TABLE "node_groups";

-- DropTable
DROP TABLE "node_types";

-- DropTable
DROP TABLE "nodes";

-- DropTable
DROP TABLE "password_reset_tokens";

-- DropTable
DROP TABLE "refresh_tokens";

-- DropTable
DROP TABLE "service_templates";

-- DropTable
DROP TABLE "services";

-- DropTable
DROP TABLE "sync_jobs";

-- DropTable
DROP TABLE "sync_resources";

-- DropTable
DROP TABLE "sync_target_configs";

-- DropTable
DROP TABLE "tenants";

-- DropTable
DROP TABLE "users";

-- CreateTable
CREATE TABLE "Tenant" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "domain" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "settings" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Tenant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "role" "UserRole" NOT NULL DEFAULT 'TENANT_ADMIN',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "tenantId" TEXT NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RefreshToken" (
    "id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" TEXT NOT NULL,

    CONSTRAINT "RefreshToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PasswordResetToken" (
    "id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "used" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" TEXT NOT NULL,

    CONSTRAINT "PasswordResetToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EntityType" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "description" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tenantId" TEXT NOT NULL,

    CONSTRAINT "EntityType_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Entity" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "image" TEXT,
    "metadata" JSONB,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "tenantId" TEXT NOT NULL,
    "entityTypeId" TEXT,
    "parentId" TEXT,

    CONSTRAINT "Entity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EntityAttribute" (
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

    CONSTRAINT "EntityAttribute_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AttributeValue" (
    "id" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "meta" JSONB,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "tenantId" TEXT NOT NULL,
    "attributeId" TEXT NOT NULL,

    CONSTRAINT "AttributeValue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EntityAttributeValue" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tenantId" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "attributeValueId" TEXT NOT NULL,

    CONSTRAINT "EntityAttributeValue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EntityVariant" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tenantId" TEXT NOT NULL,

    CONSTRAINT "EntityVariant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EntityEntityVariant" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tenantId" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "entityVariantId" TEXT NOT NULL,

    CONSTRAINT "EntityEntityVariant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NodeGroup" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "iconUrl" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "tenantId" TEXT NOT NULL,

    CONSTRAINT "NodeGroup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NodeType" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "description" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tenantId" TEXT NOT NULL,

    CONSTRAINT "NodeType_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Node" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isMenuItem" BOOLEAN NOT NULL DEFAULT false,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "title" TEXT,
    "shortDescription" TEXT,
    "descriptionHtml" TEXT,
    "seoTitle" TEXT,
    "seoDescription" TEXT,
    "imageAltText" TEXT,
    "image" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "tenantId" TEXT NOT NULL,
    "entityId" TEXT,
    "nodeGroupId" TEXT,
    "nodeTypeId" TEXT,
    "parentId" TEXT,

    CONSTRAINT "Node_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServiceTemplate" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "hasVariants" BOOLEAN NOT NULL DEFAULT false,
    "position" INTEGER NOT NULL DEFAULT 0,
    "description" JSONB NOT NULL DEFAULT '{}',
    "variantSchema" JSONB,
    "ui" JSONB NOT NULL DEFAULT '{}',
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "tenantId" TEXT NOT NULL,

    CONSTRAINT "ServiceTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Service" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "sku" TEXT,
    "variantKey" TEXT,
    "price" DECIMAL(10,2),
    "currency" TEXT NOT NULL DEFAULT 'SEK',
    "seoTitle" TEXT,
    "seoDescription" TEXT,
    "image" TEXT,
    "icon" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "serviceTemplateId" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "entityVariantId" TEXT,
    "tenantId" TEXT NOT NULL,

    CONSTRAINT "Service_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExternalConnection" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "name" TEXT,
    "credentials" JSONB NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "tenantId" TEXT NOT NULL,

    CONSTRAINT "ExternalConnection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SyncResource" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "resourceType" TEXT NOT NULL,
    "resourceId" TEXT NOT NULL,
    "targetType" TEXT NOT NULL,
    "externalId" TEXT,
    "externalHandle" TEXT,
    "syncStatus" TEXT NOT NULL,
    "syncHash" TEXT,
    "lastSyncedAt" TIMESTAMP(3),
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "tenantId" TEXT NOT NULL,

    CONSTRAINT "SyncResource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SyncJob" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "resourceType" TEXT NOT NULL,
    "resourceId" TEXT NOT NULL,
    "targetType" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "tenantId" TEXT NOT NULL,

    CONSTRAINT "SyncJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MappingSet" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "resourceType" TEXT NOT NULL,
    "targetType" TEXT NOT NULL,
    "targetSubtype" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "tenantId" TEXT NOT NULL,

    CONSTRAINT "MappingSet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FieldMapping" (
    "id" TEXT NOT NULL,
    "internalField" TEXT NOT NULL,
    "externalField" TEXT NOT NULL,
    "transformer" TEXT NOT NULL,
    "config" JSONB,
    "position" INTEGER NOT NULL DEFAULT 0,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "mappingSetId" TEXT NOT NULL,

    CONSTRAINT "FieldMapping_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IntegrationLog" (
    "id" TEXT NOT NULL,
    "provider" TEXT,
    "resourceType" TEXT,
    "resourceId" TEXT,
    "level" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "payload" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tenantId" TEXT NOT NULL,

    CONSTRAINT "IntegrationLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SyncTargetConfig" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "resourceType" TEXT NOT NULL,
    "resourceTypeKey" TEXT NOT NULL,
    "targetType" TEXT NOT NULL,
    "templateSuffix" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "tenantId" TEXT NOT NULL,

    CONSTRAINT "SyncTargetConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CollectionRuleSetTemplate" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "resourceType" TEXT NOT NULL,
    "resourceTypeKey" TEXT NOT NULL,
    "matchPolicy" TEXT NOT NULL,
    "rules" JSONB NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "tenantId" TEXT NOT NULL,

    CONSTRAINT "CollectionRuleSetTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CollectionRuleOverride" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "matchPolicy" TEXT,
    "rules" JSONB NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "tenantId" TEXT NOT NULL,
    "syncResourceId" TEXT NOT NULL,

    CONSTRAINT "CollectionRuleOverride_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Tenant_slug_key" ON "Tenant"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "User_tenantId_key" ON "User"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "RefreshToken_token_key" ON "RefreshToken"("token");

-- CreateIndex
CREATE UNIQUE INDEX "PasswordResetToken_token_key" ON "PasswordResetToken"("token");

-- CreateIndex
CREATE INDEX "EntityType_tenantId_idx" ON "EntityType"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "EntityType_tenantId_key_key" ON "EntityType"("tenantId", "key");

-- CreateIndex
CREATE INDEX "Entity_tenantId_parentId_idx" ON "Entity"("tenantId", "parentId");

-- CreateIndex
CREATE INDEX "Entity_entityTypeId_idx" ON "Entity"("entityTypeId");

-- CreateIndex
CREATE UNIQUE INDEX "Entity_tenantId_slug_key" ON "Entity"("tenantId", "slug");

-- CreateIndex
CREATE INDEX "EntityAttribute_tenantId_idx" ON "EntityAttribute"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "EntityAttribute_tenantId_key_key" ON "EntityAttribute"("tenantId", "key");

-- CreateIndex
CREATE INDEX "AttributeValue_tenantId_idx" ON "AttributeValue"("tenantId");

-- CreateIndex
CREATE INDEX "AttributeValue_attributeId_idx" ON "AttributeValue"("attributeId");

-- CreateIndex
CREATE UNIQUE INDEX "AttributeValue_attributeId_value_key" ON "AttributeValue"("attributeId", "value");

-- CreateIndex
CREATE INDEX "EntityAttributeValue_tenantId_idx" ON "EntityAttributeValue"("tenantId");

-- CreateIndex
CREATE INDEX "EntityAttributeValue_entityId_idx" ON "EntityAttributeValue"("entityId");

-- CreateIndex
CREATE INDEX "EntityAttributeValue_attributeValueId_idx" ON "EntityAttributeValue"("attributeValueId");

-- CreateIndex
CREATE UNIQUE INDEX "EntityAttributeValue_entityId_attributeValueId_key" ON "EntityAttributeValue"("entityId", "attributeValueId");

-- CreateIndex
CREATE INDEX "EntityVariant_tenantId_idx" ON "EntityVariant"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "EntityVariant_tenantId_slug_key" ON "EntityVariant"("tenantId", "slug");

-- CreateIndex
CREATE INDEX "EntityEntityVariant_tenantId_idx" ON "EntityEntityVariant"("tenantId");

-- CreateIndex
CREATE INDEX "EntityEntityVariant_entityId_idx" ON "EntityEntityVariant"("entityId");

-- CreateIndex
CREATE INDEX "EntityEntityVariant_entityVariantId_idx" ON "EntityEntityVariant"("entityVariantId");

-- CreateIndex
CREATE UNIQUE INDEX "EntityEntityVariant_entityId_entityVariantId_key" ON "EntityEntityVariant"("entityId", "entityVariantId");

-- CreateIndex
CREATE INDEX "NodeGroup_tenantId_idx" ON "NodeGroup"("tenantId");

-- CreateIndex
CREATE INDEX "NodeType_tenantId_idx" ON "NodeType"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "NodeType_tenantId_key_key" ON "NodeType"("tenantId", "key");

-- CreateIndex
CREATE INDEX "Node_tenantId_parentId_idx" ON "Node"("tenantId", "parentId");

-- CreateIndex
CREATE INDEX "Node_tenantId_entityId_idx" ON "Node"("tenantId", "entityId");

-- CreateIndex
CREATE INDEX "Node_tenantId_nodeGroupId_idx" ON "Node"("tenantId", "nodeGroupId");

-- CreateIndex
CREATE INDEX "Node_tenantId_nodeTypeId_idx" ON "Node"("tenantId", "nodeTypeId");

-- CreateIndex
CREATE UNIQUE INDEX "Node_tenantId_slug_key" ON "Node"("tenantId", "slug");

-- CreateIndex
CREATE INDEX "ServiceTemplate_tenantId_idx" ON "ServiceTemplate"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "ServiceTemplate_tenantId_key_key" ON "ServiceTemplate"("tenantId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "ServiceTemplate_tenantId_slug_key" ON "ServiceTemplate"("tenantId", "slug");

-- CreateIndex
CREATE INDEX "Service_tenantId_idx" ON "Service"("tenantId");

-- CreateIndex
CREATE INDEX "Service_serviceTemplateId_idx" ON "Service"("serviceTemplateId");

-- CreateIndex
CREATE INDEX "Service_entityId_idx" ON "Service"("entityId");

-- CreateIndex
CREATE INDEX "Service_entityVariantId_idx" ON "Service"("entityVariantId");

-- CreateIndex
CREATE UNIQUE INDEX "Service_tenantId_slug_key" ON "Service"("tenantId", "slug");

-- CreateIndex
CREATE INDEX "ExternalConnection_tenantId_idx" ON "ExternalConnection"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "ExternalConnection_tenantId_provider_key" ON "ExternalConnection"("tenantId", "provider");

-- CreateIndex
CREATE INDEX "SyncResource_tenantId_idx" ON "SyncResource"("tenantId");

-- CreateIndex
CREATE INDEX "SyncResource_tenantId_provider_idx" ON "SyncResource"("tenantId", "provider");

-- CreateIndex
CREATE INDEX "SyncResource_syncStatus_idx" ON "SyncResource"("syncStatus");

-- CreateIndex
CREATE UNIQUE INDEX "SyncResource_tenantId_provider_resourceType_resourceId_targ_key" ON "SyncResource"("tenantId", "provider", "resourceType", "resourceId", "targetType");

-- CreateIndex
CREATE INDEX "SyncJob_tenantId_idx" ON "SyncJob"("tenantId");

-- CreateIndex
CREATE INDEX "SyncJob_tenantId_provider_idx" ON "SyncJob"("tenantId", "provider");

-- CreateIndex
CREATE INDEX "SyncJob_status_idx" ON "SyncJob"("status");

-- CreateIndex
CREATE INDEX "MappingSet_tenantId_idx" ON "MappingSet"("tenantId");

-- CreateIndex
CREATE INDEX "MappingSet_tenantId_provider_idx" ON "MappingSet"("tenantId", "provider");

-- CreateIndex
CREATE UNIQUE INDEX "MappingSet_tenantId_provider_resourceType_targetType_target_key" ON "MappingSet"("tenantId", "provider", "resourceType", "targetType", "targetSubtype");

-- CreateIndex
CREATE INDEX "FieldMapping_mappingSetId_idx" ON "FieldMapping"("mappingSetId");

-- CreateIndex
CREATE INDEX "FieldMapping_mappingSetId_position_idx" ON "FieldMapping"("mappingSetId", "position");

-- CreateIndex
CREATE INDEX "IntegrationLog_tenantId_idx" ON "IntegrationLog"("tenantId");

-- CreateIndex
CREATE INDEX "IntegrationLog_tenantId_provider_idx" ON "IntegrationLog"("tenantId", "provider");

-- CreateIndex
CREATE INDEX "IntegrationLog_level_idx" ON "IntegrationLog"("level");

-- CreateIndex
CREATE INDEX "IntegrationLog_createdAt_idx" ON "IntegrationLog"("createdAt");

-- CreateIndex
CREATE INDEX "SyncTargetConfig_tenantId_idx" ON "SyncTargetConfig"("tenantId");

-- CreateIndex
CREATE INDEX "SyncTargetConfig_tenantId_provider_idx" ON "SyncTargetConfig"("tenantId", "provider");

-- CreateIndex
CREATE INDEX "SyncTargetConfig_tenantId_provider_resourceType_idx" ON "SyncTargetConfig"("tenantId", "provider", "resourceType");

-- CreateIndex
CREATE UNIQUE INDEX "SyncTargetConfig_tenantId_provider_resourceType_resourceTyp_key" ON "SyncTargetConfig"("tenantId", "provider", "resourceType", "resourceTypeKey", "targetType");

-- CreateIndex
CREATE INDEX "CollectionRuleSetTemplate_tenantId_idx" ON "CollectionRuleSetTemplate"("tenantId");

-- CreateIndex
CREATE INDEX "CollectionRuleSetTemplate_tenantId_provider_idx" ON "CollectionRuleSetTemplate"("tenantId", "provider");

-- CreateIndex
CREATE UNIQUE INDEX "CollectionRuleSetTemplate_tenantId_provider_resourceType_re_key" ON "CollectionRuleSetTemplate"("tenantId", "provider", "resourceType", "resourceTypeKey");

-- CreateIndex
CREATE INDEX "CollectionRuleOverride_tenantId_idx" ON "CollectionRuleOverride"("tenantId");

-- CreateIndex
CREATE INDEX "CollectionRuleOverride_syncResourceId_idx" ON "CollectionRuleOverride"("syncResourceId");

-- CreateIndex
CREATE UNIQUE INDEX "CollectionRuleOverride_tenantId_provider_syncResourceId_key" ON "CollectionRuleOverride"("tenantId", "provider", "syncResourceId");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RefreshToken" ADD CONSTRAINT "RefreshToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PasswordResetToken" ADD CONSTRAINT "PasswordResetToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntityType" ADD CONSTRAINT "EntityType_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Entity" ADD CONSTRAINT "Entity_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Entity" ADD CONSTRAINT "Entity_entityTypeId_fkey" FOREIGN KEY ("entityTypeId") REFERENCES "EntityType"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Entity" ADD CONSTRAINT "Entity_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Entity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntityAttribute" ADD CONSTRAINT "EntityAttribute_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttributeValue" ADD CONSTRAINT "AttributeValue_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttributeValue" ADD CONSTRAINT "AttributeValue_attributeId_fkey" FOREIGN KEY ("attributeId") REFERENCES "EntityAttribute"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntityAttributeValue" ADD CONSTRAINT "EntityAttributeValue_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntityAttributeValue" ADD CONSTRAINT "EntityAttributeValue_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "Entity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntityAttributeValue" ADD CONSTRAINT "EntityAttributeValue_attributeValueId_fkey" FOREIGN KEY ("attributeValueId") REFERENCES "AttributeValue"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntityVariant" ADD CONSTRAINT "EntityVariant_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntityEntityVariant" ADD CONSTRAINT "EntityEntityVariant_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntityEntityVariant" ADD CONSTRAINT "EntityEntityVariant_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "Entity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntityEntityVariant" ADD CONSTRAINT "EntityEntityVariant_entityVariantId_fkey" FOREIGN KEY ("entityVariantId") REFERENCES "EntityVariant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NodeGroup" ADD CONSTRAINT "NodeGroup_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NodeType" ADD CONSTRAINT "NodeType_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Node" ADD CONSTRAINT "Node_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Node" ADD CONSTRAINT "Node_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "Entity"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Node" ADD CONSTRAINT "Node_nodeGroupId_fkey" FOREIGN KEY ("nodeGroupId") REFERENCES "NodeGroup"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Node" ADD CONSTRAINT "Node_nodeTypeId_fkey" FOREIGN KEY ("nodeTypeId") REFERENCES "NodeType"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Node" ADD CONSTRAINT "Node_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Node"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceTemplate" ADD CONSTRAINT "ServiceTemplate_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Service" ADD CONSTRAINT "Service_serviceTemplateId_fkey" FOREIGN KEY ("serviceTemplateId") REFERENCES "ServiceTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Service" ADD CONSTRAINT "Service_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "Entity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Service" ADD CONSTRAINT "Service_entityVariantId_fkey" FOREIGN KEY ("entityVariantId") REFERENCES "EntityVariant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Service" ADD CONSTRAINT "Service_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExternalConnection" ADD CONSTRAINT "ExternalConnection_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SyncResource" ADD CONSTRAINT "SyncResource_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SyncJob" ADD CONSTRAINT "SyncJob_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MappingSet" ADD CONSTRAINT "MappingSet_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FieldMapping" ADD CONSTRAINT "FieldMapping_mappingSetId_fkey" FOREIGN KEY ("mappingSetId") REFERENCES "MappingSet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IntegrationLog" ADD CONSTRAINT "IntegrationLog_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SyncTargetConfig" ADD CONSTRAINT "SyncTargetConfig_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CollectionRuleSetTemplate" ADD CONSTRAINT "CollectionRuleSetTemplate_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CollectionRuleOverride" ADD CONSTRAINT "CollectionRuleOverride_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CollectionRuleOverride" ADD CONSTRAINT "CollectionRuleOverride_syncResourceId_fkey" FOREIGN KEY ("syncResourceId") REFERENCES "SyncResource"("id") ON DELETE CASCADE ON UPDATE CASCADE;
