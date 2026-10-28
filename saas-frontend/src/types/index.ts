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

export interface CreateEntityTypeData {
  key: string;
  label: string;
  description?: string;
  position?: number;
}

export interface UpdateEntityTypeData {
  key?: string;
  label?: string;
  description?: string;
  position?: number;
}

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

export interface CreateNodeTypeData {
  key: string;
  label: string;
  description?: string;
  position?: number;
}

export interface UpdateNodeTypeData {
  key?: string;
  label?: string;
  description?: string;
  position?: number;
}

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

export interface CreateEntityData {
  name: string;
  slug?: string;
  image?: string;
  parentId?: string;
  entityTypeId?: string;
  metadata?: Record<string, any>;
  position?: number;
}

export interface UpdateEntityData {
  name?: string;
  slug?: string;
  image?: string;
  parentId?: string | null;
  entityTypeId?: string | null;
  metadata?: Record<string, any>;
  position?: number;
}

// EntityVariant types
export interface EntityVariant {
  id: string;
  name: string;
  slug: string;
  position: number;
  tenantId?: string;
  createdAt?: string;
}

export interface CreateEntityVariantData {
  name: string;
  slug?: string;
  position?: number;
}

export interface UpdateEntityVariantData {
  name?: string;
  slug?: string;
  position?: number;
}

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

export interface CreateNodeGroupData {
  name: string;
  iconUrl?: string;
  position?: number;
}

export interface UpdateNodeGroupData {
  name?: string;
  iconUrl?: string;
  position?: number;
}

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

export interface CreateNodeData {
  name: string;
  slug?: string;
  parentId?: string;
  isActive?: boolean;
  isMenuItem?: boolean;
  isPrimary?: boolean;
  entityId?: string;
  nodeGroupId?: string;
  nodeTypeId?: string;
  title?: string;
  shortDescription?: string;
  descriptionHtml?: string;
  seoTitle?: string;
  seoDescription?: string;
  imageAltText?: string;
  image?: string;
  position?: number;
}

export interface UpdateNodeData {
  name?: string;
  slug?: string;
  parentId?: string | null;
  isActive?: boolean;
  isMenuItem?: boolean;
  isPrimary?: boolean;
  entityId?: string | null;
  nodeGroupId?: string | null;
  nodeTypeId?: string | null;
  title?: string;
  shortDescription?: string;
  descriptionHtml?: string;
  seoTitle?: string;
  seoDescription?: string;
  imageAltText?: string;
  image?: string;
  position?: number;
}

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

export interface CreateServiceTemplateData {
  key: string;
  slug?: string;
  name: string;
  isActive?: boolean;
  isPrimary?: boolean;
  hasVariants?: boolean;
  description?: Record<string, unknown>;
  variantSchema?: Record<string, unknown> | null;
  ui?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
}

export interface UpdateServiceTemplateData {
  key?: string;
  slug?: string;
  name?: string;
  isActive?: boolean;
  isPrimary?: boolean;
  hasVariants?: boolean;
  description?: Record<string, unknown>;
  variantSchema?: Record<string, unknown> | null;
  ui?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
}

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

export interface CreateServiceData {
  name: string;
  slug?: string;
  sku?: string;
  variantKey?: string;
  price?: number;
  currency?: string;
  seoTitle?: string;
  seoDescription?: string;
  image?: string;
  icon?: string;
  isActive?: boolean;
  serviceTemplateId: string;
  entityId: string;
  entityVariantId?: string;
}

export interface UpdateServiceData {
  name?: string;
  slug?: string;
  sku?: string;
  variantKey?: string;
  price?: number;
  currency?: string;
  seoTitle?: string;
  seoDescription?: string;
  image?: string;
  icon?: string;
  isActive?: boolean;
  serviceTemplateId?: string;
  entityId?: string;
  entityVariantId?: string | null;
}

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

export interface CreateEntityAttributeData {
  key: string;
  name: string;
  dataType?: AttributeDataType;
  unit?: string;
  isFilterable?: boolean;
  isTradeinKey?: boolean;
  position?: number;
}

export interface UpdateEntityAttributeData {
  key?: string;
  name?: string;
  dataType?: AttributeDataType;
  unit?: string;
  isFilterable?: boolean;
  isTradeinKey?: boolean;
  position?: number;
}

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

export interface CreateAttributeValueData {
  value: string;
  label: string;
  meta?: Record<string, unknown>;
  position?: number;
}

export interface UpdateAttributeValueData {
  value?: string;
  label?: string;
  meta?: Record<string, unknown>;
  position?: number;
}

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
export type IntegrationProvider = 'shopify' | 'woocommerce' | 'magento' | 'bigcommerce' | 'custom';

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

export interface CreateExternalConnectionData {
  provider: IntegrationProvider;
  name?: string;
  credentials: Record<string, unknown>;
  isActive?: boolean;
}

export interface UpdateExternalConnectionData {
  provider?: IntegrationProvider;
  name?: string;
  credentials?: Record<string, unknown>;
  isActive?: boolean;
}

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

export interface CreateSyncResourceData {
  provider: IntegrationProvider;
  resourceType: string;
  resourceId: string;
  targetType: string;
  externalId?: string;
  externalHandle?: string;
  syncStatus: SyncStatus;
  syncHash?: string;
  errorMessage?: string;
}

export interface UpdateSyncResourceData {
  externalId?: string;
  externalHandle?: string;
  syncStatus?: SyncStatus;
  syncHash?: string;
  errorMessage?: string;
}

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

export interface CreateSyncJobData {
  provider: IntegrationProvider;
  jobType: string;
  direction?: SyncDirection;
  metadata?: Record<string, unknown>;
}

export interface UpdateSyncJobData {
  status?: SyncJobStatus;
  startedAt?: string;
  completedAt?: string;
  totalItems?: number;
  processedItems?: number;
  failedItems?: number;
  errors?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
}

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

export interface CreateFieldMappingData {
  mappingSetId: string;
  internalField: string;
  externalField: string;
  transformer: FieldTransformer;
  config?: Record<string, unknown>;
  position?: number;
  enabled?: boolean;
}

export interface UpdateFieldMappingData {
  internalField?: string;
  externalField?: string;
  transformer?: FieldTransformer;
  config?: Record<string, unknown>;
  position?: number;
  enabled?: boolean;
}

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

export interface CreateMappingSetData {
  provider: IntegrationProvider;
  resourceType: string;
  targetType: string;
  /** Optional subtype for dynamic target types (e.g., metaobject type handle) */
  targetSubtype?: string;
  /** Optional filter: only apply this mapping when entity has nodes with these nodeType keys */
  nodeTypeFilter?: string[];
  isActive?: boolean;
}

export interface UpdateMappingSetData {
  /** Optional filter: only apply this mapping when entity has nodes with these nodeType keys */
  nodeTypeFilter?: string[];
  isActive?: boolean;
}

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

export interface CreateIntegrationLogData {
  provider: IntegrationProvider;
  resourceType?: string;
  resourceId?: string;
  level: LogLevel;
  message: string;
  payload?: Record<string, unknown>;
}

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

export interface CreateSyncTargetConfigData {
  provider: IntegrationProvider;
  resourceType: string;
  resourceTypeKey: string;
  targetType: string;
  templateSuffix?: string | null;
}

export interface UpdateSyncTargetConfigData {
  targetType?: string;
  templateSuffix?: string | null;
}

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
