import { z } from 'zod';
import { CONTRACT_MESSAGES } from './contract-messages.contracts';
import { MatchPolicyValues } from './records.generated';
import {
  jsonObject,
  KeySchema,
  LOG_LEVELS,
  PageQuerySchema,
  ProviderSchema,
  QueryIntSchema,
  SYNC_JOB_STATUSES,
  SYNC_RESOURCE_STATUSES,
  SYNCABLE_RESOURCE_TYPES,
  optionalNotNull,
} from './common.contracts';

// Request bodies use strictObject (unknown keys → 400, as the global
// ValidationPipe's forbidNonWhitelisted does). Query schemas strip unknown keys.

// ── Query filters ──────────────────────────────────────────────────────────

export const ProviderQuerySchema = z.object({
  provider: ProviderSchema.optional(),
});
export type ProviderQuery = z.infer<typeof ProviderQuerySchema>;

export const ProviderResourceTypeQuerySchema = z.object({
  provider: ProviderSchema.optional(),
  resourceType: KeySchema.optional(),
});
export type ProviderResourceTypeQuery = z.infer<
  typeof ProviderResourceTypeQuerySchema
>;

export const CollectionRuleOverrideQuerySchema = z.object({
  provider: ProviderSchema.optional(),
  syncResourceId: z.uuid().optional(),
});
export type CollectionRuleOverrideQuery = z.infer<
  typeof CollectionRuleOverrideQuerySchema
>;

export const SyncResourceQuerySchema = PageQuerySchema.extend({
  provider: ProviderSchema.optional(),
  syncStatus: z.enum(SYNC_RESOURCE_STATUSES).optional(),
  resourceType: KeySchema.optional(),
  targetType: KeySchema.optional(),
  // One record's sync resources (with resourceType: a page's metaobject and collection)
  resourceId: z.guid().optional(),
  // Matches the external handle or id (Shopify handles mirror the resource slug)
  search: z.string().trim().min(1).max(100).optional(),
});
export type SyncResourceQuery = z.infer<typeof SyncResourceQuerySchema>;

export const SyncJobQuerySchema = PageQuerySchema.extend({
  provider: ProviderSchema.optional(),
  status: z.enum(SYNC_JOB_STATUSES).optional(),
});
export type SyncJobQuery = z.infer<typeof SyncJobQuerySchema>;

export const IntegrationLogQuerySchema = PageQuerySchema.extend({
  provider: ProviderSchema.optional(),
  level: z.enum(LOG_LEVELS).optional(),
});
export type IntegrationLogQuery = z.infer<typeof IntegrationLogQuerySchema>;

export const DeleteOldLogsQuerySchema = z.object({
  olderThanDays: z.coerce.number().int().min(1).max(3650).default(30),
});
export type DeleteOldLogsQuery = z.infer<typeof DeleteOldLogsQuerySchema>;

// Unsync deletes from the provider unless ?deleteFromProvider=false
export const UnsyncQuerySchema = z.object({
  deleteFromProvider: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => value !== 'false'),
  connectionId: z.uuid().optional(),
});
export type UnsyncQuery = z.infer<typeof UnsyncQuerySchema>;

// Queues the queue monitor exposes (QueueMonitorService)
export const QUEUE_NAMES = [
  'entity',
  'service',
  'node',
  'location',
  'trade_in',
  'stage2',
  'lookup',
  'dead-letter',
] as const;
export const QueueNameSchema = z.enum(QUEUE_NAMES);
export type QueueName = z.infer<typeof QueueNameSchema>;

export const SyncableResourceTypeSchema = z.enum(SYNCABLE_RESOURCE_TYPES);
export type SyncableResourceType = z.infer<typeof SyncableResourceTypeSchema>;

// BullMQ job states accepted by Queue.getJobs()
export const QUEUE_JOB_TYPES = [
  'completed',
  'failed',
  'active',
  'delayed',
  'prioritized',
  'waiting',
  'waiting-children',
  'paused',
  'repeat',
  'wait',
] as const;

const JobRangeShape = {
  start: QueryIntSchema.optional(),
  end: QueryIntSchema.optional(),
};

// ?type=failed,waiting&start=0&end=50
export const QueueJobsQuerySchema = z.object({
  type: z
    .string()
    .transform((value) =>
      value
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
    )
    .pipe(z.array(z.enum(QUEUE_JOB_TYPES)).min(1))
    .optional(),
  ...JobRangeShape,
});
export type QueueJobsQuery = z.infer<typeof QueueJobsQuerySchema>;

export const JobRangeQuerySchema = z.object(JobRangeShape);
export type JobRangeQuery = z.infer<typeof JobRangeQuerySchema>;

export const ShopifyMenuQuerySchema = z.object({
  handle: KeySchema,
});
export type ShopifyMenuQuery = z.infer<typeof ShopifyMenuQuerySchema>;

// GET /integrations/shopify/product-count: active products in the store by tag and
// product type (both must match when both are given)
export const ShopifyProductCountQuerySchema = z
  .object({
    tag: z.string().trim().min(1).max(255).optional(),
    productType: z.string().trim().min(1).max(255).optional(),
  })
  .refine((query) => query.tag || query.productType, {
    message: CONTRACT_MESSAGES.tagOrProductType,
  });
export type ShopifyProductCountQuery = z.infer<
  typeof ShopifyProductCountQuerySchema
>;

// ── Request bodies ─────────────────────────────────────────────────────────

export const SyncAllEntitiesBodySchema = z.strictObject({
  entityTypeKey: KeySchema.optional(),
});
export type SyncAllEntitiesBody = z.infer<typeof SyncAllEntitiesBodySchema>;

export const SyncAllNodesBodySchema = z.strictObject({
  nodeTypeKey: KeySchema.optional(),
});
export type SyncAllNodesBody = z.infer<typeof SyncAllNodesBodySchema>;

export const SyncAllServicesBodySchema = z.strictObject({
  serviceTemplateKey: KeySchema.optional(),
});
export type SyncAllServicesBody = z.infer<typeof SyncAllServicesBodySchema>;

export const SyncBulkBodySchema = z.strictObject({
  entityTypeKey: KeySchema.optional(),
  nodeTypeKey: KeySchema.optional(),
  serviceTemplateKey: KeySchema.optional(),
});
export type SyncBulkBody = z.infer<typeof SyncBulkBodySchema>;

export const RetryRelationshipsBodySchema = z.strictObject({
  provider: ProviderSchema.default('shopify'),
});
export type RetryRelationshipsBody = z.infer<
  typeof RetryRelationshipsBodySchema
>;

export const ForceRebuildRelationshipsBodySchema = z.strictObject({
  provider: ProviderSchema.default('shopify'),
  resourceType: z.enum(SYNCABLE_RESOURCE_TYPES).optional(),
  clearFirst: z.boolean().optional(),
});
export type ForceRebuildRelationshipsBody = z.infer<
  typeof ForceRebuildRelationshipsBodySchema
>;

export const CleanQueueBodySchema = z.strictObject({
  status: z.enum(['completed', 'failed']),
  olderThanMs: z.number().int().min(0).optional(),
});
export type CleanQueueBody = z.infer<typeof CleanQueueBodySchema>;

export const ShopifyConfigBodySchema = z.strictObject({
  salesChannelIds: z.array(KeySchema).max(100).optional(),
  autoPublishCollections: z.boolean().optional(),
});
export type ShopifyConfigBody = z.infer<typeof ShopifyConfigBodySchema>;

const PublicationIdsSchema = z.array(KeySchema).max(100);

export const PublishCollectionBodySchema = z.strictObject({
  syncResourceId: z.uuid(),
  publicationIds: PublicationIdsSchema.optional(),
});
export type PublishCollectionBody = z.infer<typeof PublishCollectionBodySchema>;

export const UnpublishCollectionBodySchema = z.strictObject({
  syncResourceId: z.uuid(),
  publicationIds: PublicationIdsSchema.min(1),
});
export type UnpublishCollectionBody = z.infer<
  typeof UnpublishCollectionBodySchema
>;

export const BulkPublishCollectionsBodySchema = z.strictObject({
  syncResourceIds: z.array(z.uuid()).max(500).optional(),
});
export type BulkPublishCollectionsBody = z.infer<
  typeof BulkPublishCollectionsBodySchema
>;

export const SyncMenuBodySchema = z.strictObject({
  menuHandle: KeySchema,
  menuTitle: z.string().trim().min(1).max(255),
  nodeGroupId: z.uuid().optional(),
  // Dot path on the node, e.g. "name" or "seoTitle"
  titleField: z
    .string()
    .regex(
      /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*$/,
      'Must be a dot-separated field path',
    )
    .max(100)
    .optional(),
});
export type SyncMenuBody = z.infer<typeof SyncMenuBodySchema>;

// ── Resource DTOs (migrated from class-validator; conventions: see auth.contracts.ts) ──

// ExternalConnection
export const CreateExternalConnectionSchema = z.strictObject({
  provider: ProviderSchema,
  name: z.string().nullish(),
  credentials: jsonObject(),
  isActive: optionalNotNull(z.boolean()),
});
export type CreateExternalConnectionDto = z.infer<
  typeof CreateExternalConnectionSchema
>;

export const UpdateExternalConnectionSchema = z.strictObject({
  name: z.string().nullish(),
  credentials: optionalNotNull(jsonObject()),
  isActive: optionalNotNull(z.boolean()),
});
export type UpdateExternalConnectionDto = z.infer<
  typeof UpdateExternalConnectionSchema
>;

// SyncResource
const SyncResourceStateShape = {
  externalId: z.string().nullish(),
  externalHandle: z.string().nullish(),
  syncHash: z.string().nullish(),
  errorMessage: z.string().nullish(),
};

export const CreateSyncResourceSchema = z.strictObject({
  provider: ProviderSchema,
  resourceType: z.string().min(1),
  resourceId: z.guid(),
  targetType: z.string().min(1),
  syncStatus: z.enum(SYNC_RESOURCE_STATUSES),
  ...SyncResourceStateShape,
});
export type CreateSyncResourceDto = z.infer<typeof CreateSyncResourceSchema>;

export const UpdateSyncResourceSchema = z.strictObject({
  syncStatus: optionalNotNull(z.enum(SYNC_RESOURCE_STATUSES)),
  ...SyncResourceStateShape,
});
export type UpdateSyncResourceDto = z.infer<typeof UpdateSyncResourceSchema>;

// Manual unsync (bulk / clear)
export const BulkUnsyncSchema = z.strictObject({
  resourceType: z.enum(SYNCABLE_RESOURCE_TYPES),
  resourceIds: z.array(z.guid()).max(500),
  deleteFromProvider: optionalNotNull(z.boolean()), // default true in the service
  connectionId: optionalNotNull(z.guid()),
});
export type BulkUnsyncDto = z.infer<typeof BulkUnsyncSchema>;

export const ClearSyncRecordsByTypeSchema = z.strictObject({
  resourceType: z.enum(SYNCABLE_RESOURCE_TYPES),
  provider: optionalNotNull(ProviderSchema),
});
export type ClearSyncRecordsByTypeDto = z.infer<
  typeof ClearSyncRecordsByTypeSchema
>;

// SyncJob
export const CreateSyncJobSchema = z.strictObject({
  provider: ProviderSchema,
  resourceType: z.string().min(1),
  resourceId: z.guid(),
  targetType: z.string().min(1),
  action: z.enum(['create', 'update', 'delete']),
  status: optionalNotNull(z.enum(SYNC_JOB_STATUSES)),
});
export type CreateSyncJobDto = z.infer<typeof CreateSyncJobSchema>;

export const UpdateSyncJobSchema = z.strictObject({
  status: optionalNotNull(z.enum(SYNC_JOB_STATUSES)),
});
export type UpdateSyncJobDto = z.infer<typeof UpdateSyncJobSchema>;

// MappingSet
// Only nodes become collections; entities and services are metaobjects. An entity
// and a node with the same slug would otherwise share one collection handle.
export const COLLECTION_SOURCE_TYPE = 'node';

export const CreateMappingSetSchema = z
  .strictObject({
    provider: ProviderSchema,
    resourceType: z.string().min(1),
    targetType: z.string().min(1),
    targetSubtype: z.string().nullish(),
    nodeTypeFilter: optionalNotNull(z.array(z.string())),
    isActive: optionalNotNull(z.boolean()),
  })
  .refine(
    (set) =>
      set.targetType !== 'collection' ||
      set.resourceType === COLLECTION_SOURCE_TYPE,
    {
      message: CONTRACT_MESSAGES.onlyNodesToCollections,
      path: ['targetType'],
    },
  );
export type CreateMappingSetDto = z.infer<typeof CreateMappingSetSchema>;

export const UpdateMappingSetSchema = z.strictObject({
  nodeTypeFilter: optionalNotNull(z.array(z.string())),
  isActive: optionalNotNull(z.boolean()),
});
export type UpdateMappingSetDto = z.infer<typeof UpdateMappingSetSchema>;

// FieldMapping
const FieldMappingOptionsShape = {
  config: jsonObject().nullish(),
  position: optionalNotNull(z.number()),
  enabled: optionalNotNull(z.boolean()),
};

export const CreateFieldMappingSchema = z.strictObject({
  mappingSetId: z.guid(),
  internalField: z.string().min(1),
  externalField: z.string().min(1),
  transformer: z.string().min(1),
  ...FieldMappingOptionsShape,
});
export type CreateFieldMappingDto = z.infer<typeof CreateFieldMappingSchema>;

// POST /mapping-sets/:mappingSetId/field-mappings — mappingSetId comes from the path
export const CreateFieldMappingInSetSchema = CreateFieldMappingSchema.omit({
  mappingSetId: true,
});
export type CreateFieldMappingInSetDto = z.infer<
  typeof CreateFieldMappingInSetSchema
>;

export const UpdateFieldMappingSchema = z.strictObject({
  internalField: optionalNotNull(z.string()),
  externalField: optionalNotNull(z.string()),
  transformer: optionalNotNull(z.string()),
  ...FieldMappingOptionsShape,
});
export type UpdateFieldMappingDto = z.infer<typeof UpdateFieldMappingSchema>;

export const ReorderFieldMappingsSchema = z.strictObject({
  fieldMappingIds: z.array(z.guid()),
});
export type ReorderFieldMappingsDto = z.infer<
  typeof ReorderFieldMappingsSchema
>;

// POST /mapping-sets/preview — the form's rows (saved or not) applied to one record, nothing written
export const MappingPreviewSchema = z.strictObject({
  connectionId: z.guid(),
  resourceType: SyncableResourceTypeSchema,
  nodeTypeFilter: optionalNotNull(z.array(z.string()).max(100)),
  // A record by name; skip steps through the matches (or all records without a search)
  search: z.string().trim().min(1).max(100).optional(),
  skip: optionalNotNull(z.number().int().min(0).max(10000)),
  fieldMappings: z
    .array(
      z.strictObject({
        // Empty while the row's source is not picked yet: that row is skipped
        internalField: z.string(),
        externalField: z.string().min(1),
        transformer: z.string().min(1),
        config: jsonObject().nullish(),
        enabled: z.boolean(),
      }),
    )
    .max(200),
});
export type MappingPreviewDto = z.infer<typeof MappingPreviewSchema>;

// IntegrationLog
export const CreateIntegrationLogSchema = z.strictObject({
  provider: ProviderSchema.nullish(),
  resourceType: z.string().nullish(),
  resourceId: z.guid().nullish(),
  level: z.enum(LOG_LEVELS),
  message: z.string().min(1),
  payload: jsonObject().nullish(),
});
export type CreateIntegrationLogDto = z.infer<
  typeof CreateIntegrationLogSchema
>;

// ── Collection rules and sync target configs (previously unvalidated) ──

export const MatchPolicySchema = z.enum(MatchPolicyValues);

// Unknown keys inside rule items are dropped (the UI sends exactly these fields).
export const CollectionRuleTemplateRuleSchema = z.object({
  column: z.string().min(1),
  relation: z.string().min(1),
  value: z.object({
    source: z.string().min(1), // 'domain' | 'static'
    resource: z.string(),
    field: z.string(),
    template: z.string().nullish(),
  }),
});

export const CollectionRuleOverrideRuleSchema = z.object({
  column: z.string().min(1),
  relation: z.string().min(1),
  condition: z.string(),
});

export const CreateCollectionRuleSetTemplateSchema = z.strictObject({
  provider: ProviderSchema,
  resourceType: KeySchema,
  resourceTypeKey: KeySchema,
  matchPolicy: MatchPolicySchema,
  rules: z.array(CollectionRuleTemplateRuleSchema).max(100),
  isActive: optionalNotNull(z.boolean()),
});
export type CreateCollectionRuleSetTemplateBody = z.infer<
  typeof CreateCollectionRuleSetTemplateSchema
>;

export const UpdateCollectionRuleSetTemplateSchema = z.strictObject({
  matchPolicy: optionalNotNull(MatchPolicySchema),
  rules: optionalNotNull(z.array(CollectionRuleTemplateRuleSchema).max(100)),
  isActive: optionalNotNull(z.boolean()),
});
export type UpdateCollectionRuleSetTemplateBody = z.infer<
  typeof UpdateCollectionRuleSetTemplateSchema
>;

export const CreateCollectionRuleOverrideSchema = z.strictObject({
  provider: ProviderSchema,
  syncResourceId: z.guid(),
  matchPolicy: MatchPolicySchema.nullish(), // null → inherit the template's policy
  rules: z.array(CollectionRuleOverrideRuleSchema).max(100),
  isActive: optionalNotNull(z.boolean()),
});
export type CreateCollectionRuleOverrideBody = z.infer<
  typeof CreateCollectionRuleOverrideSchema
>;

export const UpdateCollectionRuleOverrideSchema = z.strictObject({
  matchPolicy: MatchPolicySchema.nullish(),
  rules: optionalNotNull(z.array(CollectionRuleOverrideRuleSchema).max(100)),
  isActive: optionalNotNull(z.boolean()),
});
export type UpdateCollectionRuleOverrideBody = z.infer<
  typeof UpdateCollectionRuleOverrideSchema
>;

export const CreateSyncTargetConfigSchema = z.strictObject({
  provider: ProviderSchema,
  resourceType: KeySchema,
  resourceTypeKey: KeySchema,
  targetType: KeySchema,
  templateSuffix: z.string().max(100).nullish(),
});
export type CreateSyncTargetConfigBody = z.infer<
  typeof CreateSyncTargetConfigSchema
>;

export const UpdateSyncTargetConfigSchema = z.strictObject({
  targetType: optionalNotNull(KeySchema),
  templateSuffix: z.string().max(100).nullish(),
});
export type UpdateSyncTargetConfigBody = z.infer<
  typeof UpdateSyncTargetConfigSchema
>;

// POST /integrations/shopify/:connectionId/unused-image-files/delete: the files of
// the report the user chose (SyncResource ids); only those still unused are deleted
export const DeleteUnusedImageFilesSchema = z.strictObject({
  ids: z.array(z.guid()).min(1).max(100),
});
export type DeleteUnusedImageFilesBody = z.infer<
  typeof DeleteUnusedImageFilesSchema
>;
