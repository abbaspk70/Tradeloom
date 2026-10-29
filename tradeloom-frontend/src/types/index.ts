import type { z } from 'zod';
import type * as Contracts from '@tradeloom/contracts';

// Request shapes come from the shared Zod contracts (what the gateway validates).
// Auth types
export type User = Contracts.UserRecord;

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
export type EntityType = Contracts.EntityTypeRecord;

export type CreateEntityTypeData = z.input<typeof Contracts.CreateEntityTypeSchema>;

export type UpdateEntityTypeData = z.input<typeof Contracts.UpdateEntityTypeSchema>;

// NodeType types
export type NodeType = Contracts.NodeTypeRecord;

export type CreateNodeTypeData = z.input<typeof Contracts.CreateNodeTypeSchema>;

export type UpdateNodeTypeData = z.input<typeof Contracts.UpdateNodeTypeSchema>;

// Entity types
export interface Entity extends Omit<Contracts.EntityRecord, 'metadata'> {
  entityType?: EntityType | null;
  metadata: Record<string, unknown> | null;
  variants?: EntityVariant[];
}

// Link between an entity and an entity variant
export type EntityEntityVariant = Contracts.EntityEntityVariantRecord;

export interface EntityTreeNode extends Entity {
  children: EntityTreeNode[];
}

export type CreateEntityData = z.input<typeof Contracts.CreateEntitySchema>;

export type UpdateEntityData = z.input<typeof Contracts.UpdateEntitySchema>;

// EntityVariant types
export type EntityVariant = Contracts.EntityVariantRecord;

export type CreateEntityVariantData = z.input<typeof Contracts.CreateEntityVariantSchema>;

export type UpdateEntityVariantData = z.input<typeof Contracts.UpdateEntityVariantSchema>;

// NodeGroup types
export type NodeGroup = Contracts.NodeGroupRecord;

export type CreateNodeGroupData = z.input<typeof Contracts.CreateNodeGroupSchema>;

export type UpdateNodeGroupData = z.input<typeof Contracts.UpdateNodeGroupSchema>;

// Node types
export type Node = Contracts.NodeRecord;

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

export interface ServiceTemplate extends Omit<Contracts.ServiceTemplateRecord, 'description' | 'variantSchema' | 'ui' | 'metadata'> {
  description: Record<string, unknown>;
  variantSchema: Record<string, unknown> | null;
  ui: Record<string, unknown>;
  metadata: Record<string, unknown>;
}

export type CreateServiceTemplateData = z.input<typeof Contracts.CreateServiceTemplateSchema>;

export type UpdateServiceTemplateData = z.input<typeof Contracts.UpdateServiceTemplateSchema>;

// ==================== Service Types ====================

export interface Service extends Contracts.ServiceRecord {
  serviceTemplate?: ServiceTemplate;
  entity?: Entity;
  entityVariant?: EntityVariant | null;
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

export interface EntityAttribute extends Omit<Contracts.EntityAttributeRecord, 'dataType'> {
  dataType: AttributeDataType;
  values?: AttributeValue[];
}

export type CreateEntityAttributeData = z.input<typeof Contracts.CreateEntityAttributeSchema>;

export type UpdateEntityAttributeData = z.input<typeof Contracts.UpdateEntityAttributeSchema>;

// ==================== Attribute Value Types ====================

export interface AttributeValue extends Omit<Contracts.AttributeValueRecord, 'meta'> {
  meta: Record<string, unknown> | null;
}

export type CreateAttributeValueData = z.input<typeof Contracts.CreateAttributeValueSchema>;

export type UpdateAttributeValueData = z.input<typeof Contracts.UpdateAttributeValueSchema>;

// ==================== Entity Attribute Value Types ====================

export interface EntityAttributeValue extends Contracts.EntityAttributeValueRecord {
  attributeValue: {
    value: string;
    label: string;
    attribute: { id: string; key: string; name: string; unit: string | null };
  };
}

// ==================== Integration Types ====================

// Integration Provider types
// Providers the backend has adapters for (ProviderRegistry)
export type IntegrationProvider = Contracts.Provider;

// External Connection types
export interface ExternalConnection extends Omit<Contracts.ExternalConnectionRecord, 'credentials' | 'provider'> {
  provider: IntegrationProvider;
  credentials: Record<string, unknown>;
}

export type CreateExternalConnectionData = z.input<typeof Contracts.CreateExternalConnectionSchema>;

export type UpdateExternalConnectionData = z.input<typeof Contracts.UpdateExternalConnectionSchema>;

// Sync Resource types
export type SyncStatus = (typeof Contracts.SYNC_RESOURCE_STATUSES)[number];

export interface SyncResource extends Omit<Contracts.SyncResourceRecord, 'provider' | 'syncStatus'> {
  syncStatus: SyncStatus;
  provider: IntegrationProvider;
}

export type CreateSyncResourceData = z.input<typeof Contracts.CreateSyncResourceSchema>;

export type UpdateSyncResourceData = z.input<typeof Contracts.UpdateSyncResourceSchema>;

// Sync Job types
export type SyncJobStatus = (typeof Contracts.SYNC_JOB_STATUSES)[number];

export interface SyncJob extends Omit<Contracts.SyncJobRecord, 'provider' | 'status'> {
  status: SyncJobStatus;
  provider: IntegrationProvider;
}

export type CreateSyncJobData = z.input<typeof Contracts.CreateSyncJobSchema>;

export type UpdateSyncJobData = z.input<typeof Contracts.UpdateSyncJobSchema>;

// Transformer types for field mappings
export type FieldTransformer = 'string' | 'html' | 'image' | 'template' | 'number' | 'boolean' | 'json';

// Field Mapping types
export interface FieldMapping extends Omit<Contracts.FieldMappingRecord, 'config' | 'transformer'> {
  transformer: FieldTransformer;
  config: Record<string, unknown> | null;
}

export type CreateFieldMappingData = z.input<typeof Contracts.CreateFieldMappingSchema>;

export type UpdateFieldMappingData = z.input<typeof Contracts.UpdateFieldMappingSchema>;

// Mapping Set types
export interface MappingSet extends Omit<Contracts.MappingSetRecord, 'provider'> {
  provider: IntegrationProvider;
  fieldMappings?: FieldMapping[];
}

export type CreateMappingSetData = z.input<typeof Contracts.CreateMappingSetSchema>;

export type UpdateMappingSetData = z.input<typeof Contracts.UpdateMappingSetSchema>;

// Integration Log types
export type LogLevel = (typeof Contracts.LOG_LEVELS)[number];

export interface IntegrationLog extends Omit<Contracts.IntegrationLogRecord, 'payload' | 'provider' | 'level'> {
  level: LogLevel;
  provider: IntegrationProvider | null;
  payload: Record<string, unknown> | null;
}

export type CreateIntegrationLogData = z.input<typeof Contracts.CreateIntegrationLogSchema>;

// Sync Target Config types
export interface SyncTargetConfig extends Omit<Contracts.SyncTargetConfigRecord, 'provider'> {
  provider: IntegrationProvider;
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
