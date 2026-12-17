import { z } from 'zod';

// Computed responses of integration-service: provider metadata, queue monitoring,
// manual sync/unsync and Shopify operations. The backend types its return values
// with these inferred types, so a shape change fails the backend build as well as
// the frontend's development check.

// ==================== Provider metadata ====================

export const FIELD_TYPES = [
  'string',
  'number',
  'boolean',
  'html',
  'image',
  'json',
  'date',
] as const;

export const FieldDefinitionSchema = z.object({
  key: z.string(),
  label: z.string(),
  type: z.enum(FIELD_TYPES),
  required: z.boolean().optional(),
  description: z.string().optional(),
  group: z.string().optional(), // source fields only
  // Target fields read from the store only:
  providerType: z.string().optional(), // the store's exact type, e.g. list.collection_reference
  transformers: z.array(z.string()).optional(), // the transformers that fit it, most fitting first
  // Applied when the field is chosen in a mapping row; only when one choice is certain
  suggestion: z
    .object({
      transformer: z.string(),
      config: z.record(z.string(), z.unknown()).optional(),
    })
    .optional(),
});
export type FieldDefinition = z.infer<typeof FieldDefinitionSchema>;

export const TargetTypeDefinitionSchema = z.object({
  key: z.string(),
  label: z.string(),
  description: z.string().optional(),
  fields: z.array(FieldDefinitionSchema),
  // Subtypes (e.g. Shopify metaobject types) are fetched per connection
  isDynamic: z.boolean().optional(),
  subtypeLabel: z.string().optional(),
  // Metafield definitions are fetched per connection, without a subtype
  hasMetafields: z.boolean().optional(),
});
export type TargetTypeDefinition = z.infer<typeof TargetTypeDefinitionSchema>;

export const TargetSubtypeDefinitionSchema = z.object({
  key: z.string(),
  label: z.string(),
  description: z.string().optional(),
});
export type TargetSubtypeDefinition = z.infer<
  typeof TargetSubtypeDefinitionSchema
>;

export const TransformerDefinitionSchema = z.object({
  key: z.string(),
  label: z.string(),
  description: z.string().optional(),
  configSchema: z.record(z.string(), z.unknown()).optional(), // JSON Schema
});
export type TransformerDefinition = z.infer<typeof TransformerDefinitionSchema>;

export const ProviderMetadataSchema = z.object({
  key: z.string(),
  name: z.string(),
  description: z.string().optional(),
  logo: z.string().optional(),
  docsUrl: z.string().optional(),
});
export type ProviderMetadata = z.infer<typeof ProviderMetadataSchema>;

export const CredentialFieldDefinitionSchema = z.object({
  key: z.string(),
  label: z.string(),
  type: z.enum(['string', 'password', 'url']), // 'password' fields are secret
  required: z.boolean(),
  placeholder: z.string().optional(),
  description: z.string().optional(),
});
export type CredentialFieldDefinition = z.infer<
  typeof CredentialFieldDefinitionSchema
>;

export const CredentialSchemaSchema = z.object({
  fields: z.array(CredentialFieldDefinitionSchema),
});
export type CredentialSchema = z.infer<typeof CredentialSchemaSchema>;

export const ResourceTypeSummarySchema = z.object({
  key: z.string(),
  label: z.string(),
  description: z.string().optional(),
});
export type ResourceTypeSummary = z.infer<typeof ResourceTypeSummarySchema>;

export const ResourceTypeKeySchema = z.object({
  key: z.string(),
  label: z.string(),
});
export type ResourceTypeKey = z.infer<typeof ResourceTypeKeySchema>;

// ==================== Queue monitoring ====================

export const QueueStatsSchema = z.object({
  name: z.string(),
  waiting: z.number().int(),
  active: z.number().int(),
  completed: z.number().int(),
  failed: z.number().int(),
  delayed: z.number().int(),
  paused: z.boolean(),
});
export type QueueStats = z.infer<typeof QueueStatsSchema>;

export const JobInfoSchema = z.object({
  id: z.string(),
  name: z.string(),
  data: z.record(z.string(), z.unknown()),
  progress: z.number(),
  attemptsMade: z.number().int(),
  failedReason: z.string().optional(),
  timestamp: z.number(), // epoch ms
  finishedOn: z.number().optional(),
  processedOn: z.number().optional(),
});
export type JobInfo = z.infer<typeof JobInfoSchema>;

export const RetriedCountResponseSchema = z.object({
  retriedCount: z.number().int(),
});
export const CleanedCountResponseSchema = z.object({
  cleaned: z.number().int(),
});

// ==================== Manual sync / unsync ====================

export const ManualSyncResultSchema = z.object({
  success: z.boolean(),
  message: z.string(),
});
export type ManualSyncResult = z.infer<typeof ManualSyncResultSchema>;

export const BulkSyncResultSchema = ManualSyncResultSchema.extend({
  count: z.number().int(),
  operationId: z.string(),
});
export type BulkSyncResult = z.infer<typeof BulkSyncResultSchema>;

export const RelationshipRetryResultSchema = ManualSyncResultSchema.extend({
  total: z.number().int(),
  succeeded: z.number().int(),
  stillPending: z.number().int(),
  failed: z.number().int(),
});
export type RelationshipRetryResult = z.infer<
  typeof RelationshipRetryResultSchema
>;

export const RelationshipRebuildResultSchema =
  RelationshipRetryResultSchema.extend({
    skipped: z.number().int(),
  });
export type RelationshipRebuildResult = z.infer<
  typeof RelationshipRebuildResultSchema
>;

export const UnsyncResultSchema = ManualSyncResultSchema.extend({
  syncResourceId: z.string().optional(),
  externalId: z.string().optional(),
  deletedFromProvider: z.boolean().optional(),
});
export type UnsyncResult = z.infer<typeof UnsyncResultSchema>;

export const BulkUnsyncResultSchema = ManualSyncResultSchema.extend({
  total: z.number().int(),
  succeeded: z.number().int(),
  failed: z.number().int(),
  results: z.array(
    z.object({
      resourceId: z.string(),
      success: z.boolean(),
      error: z.string().optional(),
    }),
  ),
});
export type BulkUnsyncResult = z.infer<typeof BulkUnsyncResultSchema>;

export const ClearSyncRecordsResultSchema = ManualSyncResultSchema.extend({
  cleared: z.number().int(),
  resourceType: z.string(),
  provider: z.string().optional(),
});
export type ClearSyncRecordsResult = z.infer<
  typeof ClearSyncRecordsResultSchema
>;

// ==================== Shopify ====================

export const ShopifySalesChannelSchema = z.object({
  id: z.string(),
  name: z.string(),
  supportsFuturePublishing: z.boolean(),
  app: z.object({ id: z.string(), title: z.string() }).optional(),
});
export type ShopifySalesChannel = z.infer<typeof ShopifySalesChannelSchema>;

export const ShopifyConfigSchema = z.object({
  salesChannelIds: z.array(z.string()),
  autoPublishCollections: z.boolean(),
});
export type ShopifyConfig = z.infer<typeof ShopifyConfigSchema>;

export const ShopifyPublishResultSchema = z.object({
  published: z.array(z.string()),
  errors: z.array(z.string()),
});
export type ShopifyPublishResult = z.infer<typeof ShopifyPublishResultSchema>;

export const ShopifyBulkPublishResultSchema = z.object({
  total: z.number().int(),
  succeeded: z.number().int(),
  failed: z.number().int(),
  results: z.array(
    z.object({
      syncResourceId: z.string(),
      success: z.boolean(),
      error: z.string().optional(),
    }),
  ),
});
export type ShopifyBulkPublishResult = z.infer<
  typeof ShopifyBulkPublishResultSchema
>;

export const CollectionPublicationStatusSchema = z.object({
  syncResourceId: z.string(),
  resourceId: z.string(),
  externalId: z.string(),
  externalHandle: z.string().nullable(),
  publishedToChannels: z.array(z.string()),
  unpublishedChannels: z.array(z.string()),
});
export type CollectionPublicationStatus = z.infer<
  typeof CollectionPublicationStatusSchema
>;

export interface ShopifyMenuItem {
  id: string;
  title: string;
  type: string;
  resourceId: string | null;
  url: string | null;
  items: ShopifyMenuItem[];
}
export const ShopifyMenuItemSchema: z.ZodType<ShopifyMenuItem> = z.object({
  id: z.string(),
  title: z.string(),
  type: z.string(),
  resourceId: z.string().nullable(),
  url: z.string().nullable(),
  get items() {
    return z.array(ShopifyMenuItemSchema);
  },
});

export const ShopifyMenuSchema = z.object({
  id: z.string(),
  title: z.string(),
  handle: z.string(),
  items: z.array(ShopifyMenuItemSchema),
});
export type ShopifyMenu = z.infer<typeof ShopifyMenuSchema>;

export const MenuSyncResultSchema = ManualSyncResultSchema.extend({
  menuId: z.string().optional(),
  itemCount: z.number().int(),
  skippedCount: z.number().int(),
});
export type MenuSyncResult = z.infer<typeof MenuSyncResultSchema>;

// POST /integrations/shopify/menu-sync/preview: what a menu sync with the same body
// would change, nothing written. Items are named by their path of titles.
export interface MenuPreviewItem {
  title: string;
  type: string;
  resourceId: string | null;
  url: string | null;
  items: MenuPreviewItem[];
}
export const MenuPreviewItemSchema: z.ZodType<MenuPreviewItem> = z.object({
  title: z.string(),
  type: z.string(),
  resourceId: z.string().nullable(),
  url: z.string().nullable(),
  get items() {
    return z.array(MenuPreviewItemSchema);
  },
});
const MenuPathSchema = z.array(z.string());
export const MenuSyncPreviewSchema = z.object({
  /** False when the sync would create the menu */
  menuExists: z.boolean(),
  currentCount: z.number().int(),
  newCount: z.number().int(),
  /** The menu the sync would save */
  items: z.array(MenuPreviewItemSchema),
  added: z.array(MenuPathSchema),
  /** Removed items, including links not made by Tradeloom (the sync replaces the menu) */
  removed: z.array(MenuPathSchema),
  moved: z.array(z.object({ from: MenuPathSchema, to: MenuPathSchema })),
  renamed: z.array(z.object({ path: MenuPathSchema, title: z.string() })),
  /** Parents (path; [] is the top level) whose remaining items change order */
  reordered: z.array(MenuPathSchema),
  /** Menu pages left out: no Shopify object yet */
  skipped: z.array(z.object({ nodeId: z.string(), name: z.string() })),
  /** Menu pages left out: deeper than Shopify's three levels */
  tooDeep: z.array(z.object({ nodeId: z.string(), name: z.string() })),
});
export type MenuSyncPreview = z.infer<typeof MenuSyncPreviewSchema>;

// GET /integrations/shopify/product-count
export const ShopifyProductCountSchema = z.object({
  count: z.number().int(),
  /** AT_LEAST when Shopify stopped counting (very large results) */
  precision: z.enum(['EXACT', 'AT_LEAST']),
  /** The Shopify search the count ran */
  query: z.string(),
});
export type ShopifyProductCount = z.infer<typeof ShopifyProductCountSchema>;

// POST /integrations/mapping-sets/preview
export const MappingPreviewFieldSchema = z.object({
  internalField: z.string(),
  externalField: z.string(),
  value: z.unknown(),
  /** Why the field would not be sent, or is sent incomplete (a reference not synced yet) */
  error: z.string().optional(),
  /** What the sync does differently from the preview (uploads an image first) */
  note: z.string().optional(),
});
export const MappingPreviewResultSchema = z.object({
  /** The record previewed; null when none matches */
  record: z.object({ id: z.string(), name: z.string() }).nullable(),
  /** Another record matches after this one */
  hasMore: z.boolean(),
  fields: z.array(MappingPreviewFieldSchema),
});
export type MappingPreviewResult = z.infer<typeof MappingPreviewResultSchema>;

// GET /integrations/shopify/:connectionId/unused-image-files: images Tradeloom
// uploaded to Shopify Files that no entity, page, node group or service type uses now
export const UnusedImageFileSchema = z.object({
  // The SyncResource that remembers the upload
  id: z.string(),
  fileGid: z.string(),
  // The address it was uploaded from
  url: z.string(),
  uploadedAt: z.string(),
});
export const UnusedImageFilesSchema = z.object({
  files: z.array(UnusedImageFileSchema),
  // Uploaded files still used
  inUse: z.number().int(),
  // Records whose last sync did not finish: their store entry may still show an old file
  notSyncedRecords: z.number().int(),
});
export type UnusedImageFiles = z.infer<typeof UnusedImageFilesSchema>;

export const DeleteUnusedImageFilesResultSchema = z.object({
  deleted: z.number().int(),
  // Chosen files that are in use again or were already removed: left alone
  skipped: z.number().int(),
  failed: z.array(
    z.object({ id: z.string(), url: z.string(), error: z.string() }),
  ),
});
export type DeleteUnusedImageFilesResult = z.infer<
  typeof DeleteUnusedImageFilesResultSchema
>;

// GET /integrations/shopify/:connectionId/template-check: store entries whose template
// is not the one their type's sync target config names. Read only.
export const TemplateMismatchSchema = z.object({
  resourceType: z.enum(['entity', 'node', 'service']),
  resourceId: z.string(),
  name: z.string(),
  // The record's entity type, node type or service type key (null: it has none)
  typeKey: z.string().nullable(),
  targetType: z.enum(['metaobject', 'collection']),
  handle: z.string().nullable(),
  // The suffix its type's sync target config names. null: it names none, so a sync
  // sends none and the entry keeps what it has (expected the default template)
  expected: z.string().nullable(),
  // The suffix the entry has in the store now; null = the default template
  actual: z.string().nullable(),
});
export type TemplateMismatch = z.infer<typeof TemplateMismatchSchema>;

export const TemplateCheckSchema = z.object({
  mismatches: z.array(TemplateMismatchSchema),
  // Entries compared
  checked: z.number().int(),
  // Synced entries Shopify no longer has
  notInStore: z.number().int(),
});
export type TemplateCheck = z.infer<typeof TemplateCheckSchema>;

// GET /integrations/shopify/:connectionId/theme-templates: the templates of the shop's
// published theme a sync target config can name
export const ThemeTemplateSchema = z.object({
  // e.g. templates/metaobject/entities.device.json
  filename: z.string(),
  targetType: z.enum(['metaobject', 'collection']),
  // The metaobject type the template is for (null for collections)
  metaobjectType: z.string().nullable(),
  // What a config stores to use it; null = the type's default template
  suffix: z.string().nullable(),
});
export type ThemeTemplate = z.infer<typeof ThemeTemplateSchema>;

export const ThemeTemplatesSchema = z.object({
  themeName: z.string().nullable(),
  templates: z.array(ThemeTemplateSchema),
  // The metaobject type each resource type syncs to (its mapping sets)
  metaobjectTypes: z.array(
    z.object({ resourceType: z.string(), metaobjectType: z.string() }),
  ),
  // Why the theme could not be read (e.g. the app lacks read_themes); null when read
  unavailableReason: z.string().nullable(),
});
export type ThemeTemplates = z.infer<typeof ThemeTemplatesSchema>;
