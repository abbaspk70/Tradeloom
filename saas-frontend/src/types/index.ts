import type { z } from 'zod';
import type * as Contracts from '@saas/contracts';

// Request shapes come from the shared Zod contracts (what the gateway validates).
// Auth types
export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: 'SUPER_ADMIN' | 'TENANT_ADMIN' | 'USER';
  tenantId: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface LoginCredentials {
  email: string;
  password: string;
}

export interface SignupData {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  companyName: string;
  companySlug: string;
}

// EntityType types
export interface EntityType {
  id: string;
  key: string;
  label: string;
  description: string | null;
  position: number;
  tenantId?: string;
  createdAt?: string;
}

export type CreateEntityTypeData = z.input<typeof Contracts.CreateEntityTypeSchema>;

export type UpdateEntityTypeData = z.input<typeof Contracts.UpdateEntityTypeSchema>;

// NodeType types
export interface NodeType {
  id: string;
  key: string;
  label: string;
  description: string | null;
  position: number;
  tenantId?: string;
  createdAt?: string;
}

export type CreateNodeTypeData = z.input<typeof Contracts.CreateNodeTypeSchema>;

export type UpdateNodeTypeData = z.input<typeof Contracts.UpdateNodeTypeSchema>;

// Entity types
export interface Entity {
  id: string;
  name: string;
  slug: string;
  image: string | null;
  parentId: string | null;
  entityTypeId?: string | null;
  entityType?: EntityType | null;
  metadata: Record<string, any> | null;
  position: number;
  tenantId?: string;
  createdAt?: string;
  updatedAt?: string;
  variants?: EntityVariant[];
}

export interface EntityTreeNode extends Entity {
  children: EntityTreeNode[];
}

export type CreateEntityData = z.input<typeof Contracts.CreateEntitySchema>;

export type UpdateEntityData = z.input<typeof Contracts.UpdateEntitySchema>;

// EntityVariant types
export interface EntityVariant {
  id: string;
  name: string;
  slug: string;
  position: number;
  tenantId?: string;
  createdAt?: string;
}

export type CreateEntityVariantData = z.input<typeof Contracts.CreateEntityVariantSchema>;

export type UpdateEntityVariantData = z.input<typeof Contracts.UpdateEntityVariantSchema>;

// NodeGroup types
export interface NodeGroup {
  id: string;
  name: string;
  iconUrl: string | null;
  position: number;
  tenantId?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type CreateNodeGroupData = z.input<typeof Contracts.CreateNodeGroupSchema>;

export type UpdateNodeGroupData = z.input<typeof Contracts.UpdateNodeGroupSchema>;

// Node types
export interface Node {
  id: string;
  name: string;
  slug: string;
  position: number;
  isActive: boolean;
  isMenuItem: boolean;
  isPrimary: boolean;
  entityId: string | null;
  nodeGroupId: string | null;
  nodeTypeId: string | null;
  parentId: string | null;
  title: string | null;
  shortDescription: string | null;
  descriptionHtml: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  imageAltText: string | null;
  image: string | null;
  tenantId?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface NodeTreeNode extends Node {
  children: NodeTreeNode[];
  relatedNodes?: Node[];
}

export type CreateNodeData = z.input<typeof Contracts.CreateNodeSchema>;

export type UpdateNodeData = z.input<typeof Contracts.UpdateNodeSchema>;

// Service types
export enum AttributeType {
  STRING = 'string',
  NUMBER = 'number',
  BOOLEAN = 'boolean',
  SELECT = 'select',
  JSON = 'json',
  RICHTEXT = 'richtext',
}

export enum UiComponent {
  INPUT = 'input',
  TEXTAREA = 'textarea',
  SELECT = 'select',
  EDITOR = 'editor',
}

// ==================== ServiceTemplate Types ====================

export interface ServiceTemplate {
  id: string;
  key: string;
  slug: string;
  name: string;
  isActive: boolean;
  isPrimary: boolean;
  hasVariants: boolean;
  position: number;
  description: Record<string, unknown>;
  variantSchema: Record<string, unknown> | null;
  ui: Record<string, unknown>;
  metadata: Record<string, unknown>;
  tenantId?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type CreateServiceTemplateData = z.input<typeof Contracts.CreateServiceTemplateSchema>;

export type UpdateServiceTemplateData = z.input<typeof Contracts.UpdateServiceTemplateSchema>;

// ==================== Service Types ====================

export interface Service {
  id: string;
  name: string;
  slug: string;
  sku: string | null;
  variantKey: string | null;
  price: number | null;
  currency: string;
  seoTitle: string | null;
  seoDescription: string | null;
  image: string | null;
  icon: string | null;
  isActive: boolean;
  serviceTemplateId: string;
  serviceTemplate?: ServiceTemplate;
  entityId: string;
  entity?: Entity;
  entityVariantId: string | null;
  entityVariant?: EntityVariant | null;
  tenantId?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type CreateServiceData = z.input<typeof Contracts.CreateServiceSchema>;

export type UpdateServiceData = z.input<typeof Contracts.UpdateServiceSchema>;

// ==================== Entity Attribute Types ====================

export enum AttributeDataType {
  STRING = 'STRING',
  NUMBER = 'NUMBER',
  BOOLEAN = 'BOOLEAN',
  ENUM = 'ENUM',
}

export interface EntityAttribute {
  id: string;
  key: string;
  name: string;
  dataType: AttributeDataType;
  unit: string | null;
  isFilterable: boolean;
  isTradeinKey: boolean;
  position: number;
  tenantId?: string;
  createdAt?: string;
  updatedAt?: string;
  values?: AttributeValue[];
}

export type CreateEntityAttributeData = z.input<typeof Contracts.CreateEntityAttributeSchema>;

export type UpdateEntityAttributeData = z.input<typeof Contracts.UpdateEntityAttributeSchema>;

// ==================== Attribute Value Types ====================

export interface AttributeValue {
  id: string;
  value: string;
  label: string;
  meta: Record<string, unknown> | null;
  position: number;
  attributeId: string;
  createdAt?: string;
  updatedAt?: string;
}

export type CreateAttributeValueData = z.input<typeof Contracts.CreateAttributeValueSchema>;

export type UpdateAttributeValueData = z.input<typeof Contracts.UpdateAttributeValueSchema>;

// ==================== Entity Attribute Value Types ====================

export interface EntityAttributeValue {
  id: string;
  entityId: string;
  attributeValueId: string;
  attributeValue: {
    id: string;
    value: string;
    label: string;
    attribute: { id: string; key: string; name: string; unit: string | null };
  };
  createdAt?: string;
}

// ==================== Integration Types ====================

// Integration Provider types
// Providers the backend has adapters for (ProviderRegistry)
export type IntegrationProvider = Contracts.Provider;

// External Connection types
export interface ExternalConnection {
  id: string;
  provider: IntegrationProvider;
  name: string | null;
  credentials: Record<string, unknown>;
  isActive: boolean;
  tenantId?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type CreateExternalConnectionData = z.input<typeof Contracts.CreateExternalConnectionSchema>;

export type UpdateExternalConnectionData = z.input<typeof Contracts.UpdateExternalConnectionSchema>;

// Sync Resource types
export type SyncStatus = 'pending' | 'syncing' | 'synced' | 'failed' | 'unsyncing' | 'deleted';

export interface SyncResource {
  id: string;
  provider: IntegrationProvider;
  resourceType: string;
  resourceId: string;
  targetType: string;
  /** External ID from the provider (e.g., Shopify GID) */
  externalId: string | null;
  externalHandle: string | null;
  syncStatus: SyncStatus;
  syncHash: string | null;
  lastSyncedAt: string | null;
  errorMessage: string | null;
  /** Two-stage sync tracking */
  creationSyncedAt: string | null;
  relationshipsSyncedAt: string | null;
  syncStage: string | null;
  tenantId?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type CreateSyncResourceData = z.input<typeof Contracts.CreateSyncResourceSchema>;

export type UpdateSyncResourceData = z.input<typeof Contracts.UpdateSyncResourceSchema>;

// Sync Job types
export type SyncJobStatus = 'pending' | 'running' | 'completed' | 'failed' | 'cancelled';
export type SyncDirection = 'inbound' | 'outbound' | 'bidirectional';

export interface SyncJob {
  id: string;
  provider: IntegrationProvider;
  jobType: string;
  status: SyncJobStatus;
  direction: SyncDirection;
  startedAt: string | null;
  completedAt: string | null;
  totalItems: number;
  processedItems: number;
  failedItems: number;
  errors: Record<string, unknown> | null;
  metadata: Record<string, unknown> | null;
  tenantId?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type CreateSyncJobData = z.input<typeof Contracts.CreateSyncJobSchema>;

export type UpdateSyncJobData = z.input<typeof Contracts.UpdateSyncJobSchema>;

// Transformer types for field mappings
export type FieldTransformer = 'string' | 'html' | 'image' | 'template' | 'number' | 'boolean' | 'json';

// Field Mapping types
export interface FieldMapping {
  id: string;
  mappingSetId: string;
  internalField: string;
  externalField: string;
  transformer: FieldTransformer;
  config: Record<string, unknown> | null;
  position: number;
  enabled: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export type CreateFieldMappingData = z.input<typeof Contracts.CreateFieldMappingSchema>;

export type UpdateFieldMappingData = z.input<typeof Contracts.UpdateFieldMappingSchema>;

// Mapping Set types
export interface MappingSet {
  id: string;
  provider: IntegrationProvider;
  resourceType: string;
  targetType: string;
  /** Optional subtype for dynamic target types (e.g., metaobject type handle) */
  targetSubtype?: string | null;
  /** Optional filter: only apply this mapping when entity has nodes with these nodeType keys */
  nodeTypeFilter?: string[];
  isActive: boolean;
  tenantId?: string;
  createdAt?: string;
  updatedAt?: string;
  fieldMappings?: FieldMapping[];
}

export type CreateMappingSetData = z.input<typeof Contracts.CreateMappingSetSchema>;

export type UpdateMappingSetData = z.input<typeof Contracts.UpdateMappingSetSchema>;

// Integration Log types
export type LogLevel = 'info' | 'warning' | 'error';

export interface IntegrationLog {
  id: string;
  provider: IntegrationProvider;
  resourceType: string | null;
  resourceId: string | null;
  level: LogLevel;
  message: string;
  payload: Record<string, unknown> | null;
  tenantId?: string;
  createdAt?: string;
}

export type CreateIntegrationLogData = z.input<typeof Contracts.CreateIntegrationLogSchema>;

// Sync Target Config types
export interface SyncTargetConfig {
  id: string;
  provider: IntegrationProvider;
  resourceType: string;
  resourceTypeKey: string;
  targetType: string;
  templateSuffix: string | null;
  tenantId?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type CreateSyncTargetConfigData = z.input<typeof Contracts.CreateSyncTargetConfigSchema>;

export type UpdateSyncTargetConfigData = z.input<typeof Contracts.UpdateSyncTargetConfigSchema>;

// ==================== Shopify-Specific Types ====================

export interface ShopifySalesChannel {
  id: string;
  name: string;
  supportsFuturePublishing: boolean;
  app?: {
    id: string;
    title: string;
  };
}

export interface ShopifyConfig {
  salesChannelIds: string[];
  autoPublishCollections: boolean;
}

export interface ShopifyConfigUpdate {
  salesChannelIds?: string[];
  autoPublishCollections?: boolean;
}

export interface ShopifyPublishResult {
  published: string[];
  errors: string[];
}

export interface ShopifyBulkPublishResult {
  total: number;
  succeeded: number;
  failed: number;
  results: Array<{
    syncResourceId: string;
    success: boolean;
    error?: string;
  }>;
}

export interface ShopifyCollectionPublicationStatus {
  syncResourceId: string;
  resourceId: string;
  externalId: string;
  externalHandle: string | null;
  publishedToChannels: string[];
  unpublishedChannels: string[];
}

export interface ShopifySyncedCollection {
  syncResourceId: string;
  resourceId: string;
  resourceType: string;
  externalId: string | null;
  externalHandle: string | null;
  syncStatus: string;
  lastSyncedAt: string | null;
}

export interface ShopifyMenuItem {
  id: string;
  title: string;
  type: string;
  resourceId: string | null;
  url: string | null;
  items?: ShopifyMenuItem[];
}

export interface ShopifyMenu {
  id: string;
  title: string;
  handle: string;
  items: ShopifyMenuItem[];
}

export type UpdateProfileData = z.input<typeof Contracts.UpdateProfileSchema>;
export type GenerateServicesData = z.input<typeof Contracts.GenerateServiceRequestSchema>;
