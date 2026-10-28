import { z } from 'zod';
import {
  KeySchema,
  LOG_LEVELS,
  ProviderSchema,
  QueryIntSchema,
  QueryLimitSchema,
  SYNC_JOB_STATUSES,
  SYNC_RESOURCE_STATUSES,
  SYNCABLE_RESOURCE_TYPES,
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

export const MappingSetByProviderQuerySchema = z.object({
  resourceType: KeySchema,
  targetType: KeySchema,
});
export type MappingSetByProviderQuery = z.infer<
  typeof MappingSetByProviderQuerySchema
>;

export const SyncResourceQuerySchema = z.object({
  provider: ProviderSchema.optional(),
  syncStatus: z.enum(SYNC_RESOURCE_STATUSES).optional(),
});
export type SyncResourceQuery = z.infer<typeof SyncResourceQuerySchema>;

export const SyncJobQuerySchema = z.object({
  provider: ProviderSchema.optional(),
  status: z.enum(SYNC_JOB_STATUSES).optional(),
});
export type SyncJobQuery = z.infer<typeof SyncJobQuerySchema>;

export const IntegrationLogQuerySchema = z.object({
  provider: ProviderSchema.optional(),
  level: z.enum(LOG_LEVELS).optional(),
  limit: QueryLimitSchema.optional(),
  offset: QueryIntSchema.optional(),
});
export type IntegrationLogQuery = z.infer<typeof IntegrationLogQuerySchema>;

export const LimitQuerySchema = z.object({
  limit: QueryLimitSchema.optional(),
});
export type LimitQuery = z.infer<typeof LimitQuerySchema>;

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
