/**
 * Event Bus Constants
 *
 * Queue names, event types, and configuration for BullMQ
 */

// Queue names for different sync operations
export const SYNC_QUEUES = {
  ENTITY: 'sync-entity',
  SERVICE: 'sync-service',
  NODE: 'sync-node',
  LOCATION: 'sync-location',
  TRADE_IN: 'sync-trade-in',
} as const;

// Notes to chat-service that a record its copy of the shop's knowledge shows may have
// changed (docs/design/chatbot.md § 3). Its own queue: the sync-* queues deliver each
// job to integration-service only. Notes within CHAT_INDEX_DELAY_MS collapse into one.
export const CHAT_INDEX_QUEUE = 'chat-index' as const;
export const CHAT_INDEX_DELAY_MS = 5_000;

// Queue for async image uploads
export const IMAGE_UPLOAD_QUEUE = 'image-upload' as const;

// Dead letter queue for failed jobs
export const DEAD_LETTER_QUEUE = 'sync-dead-letter';

// Stage 2 (relationship building) of a two-stage bulk sync, one job per operation
export const STAGE2_QUEUE = 'sync-stage2';

// Edits to lookups (templates, variants, node groups and types, entity types) whose
// columns synced records copy; integration-service re-syncs those records
export const LOOKUP_QUEUE = 'sync-lookup';

/**
 * The columns of each lookup that entity, node or service sync data copies, or is
 * ordered by (see SourceDataService). An edit that changes none of them re-syncs nothing.
 */
export const LOOKUP_SYNCED_COLUMNS = {
  serviceTemplate: [
    // Inactive types' repairs drop out of the lists (offeredServiceWhere)
    'isActive',
    'key',
    'name',
    'slug',
    'position',
    'hasVariants',
    'description',
    'variantSchema',
    'iconUrl',
    'warrantyMonths',
    'durationMinutes',
    'durationMaxMinutes',
    'seoTitleTemplate',
    'seoDescriptionTemplate',
    'faq',
    'customFields',
  ],
  entityVariant: ['name', 'slug'],
  nodeGroup: ['name', 'iconUrl', 'position'],
  nodeType: ['key', 'label', 'description'],
  entityType: ['key', 'label'],
  // The shop's profile: business fields, booking link, the labels' language and the
  // currency of every price
  businessProfile: [
    'name',
    'website',
    'email',
    'phone',
    'bookingUrl',
    'locale',
    'currency',
  ],
} as const;

// Event action types
export const EVENT_ACTIONS = {
  CREATED: 'created',
  UPDATED: 'updated',
  DELETED: 'deleted',
} as const;

// Resource types (matches source-fields.constants.ts)
export const RESOURCE_TYPES = {
  ENTITY: 'entity',
  SERVICE: 'service',
  NODE: 'node',
  LOCATION: 'location',
  TRADE_IN: 'trade_in',
} as const;

// Collection rules of approved content drafts (CollectionRuleRequest), set by
// integration-service once the page's collection exists
export const COLLECTION_RULE_QUEUE = 'content-collection-rule';

// Default job options with retry and backoff
export const DEFAULT_JOB_OPTIONS = {
  attempts: 5,
  backoff: {
    type: 'exponential' as const,
    delay: 1000, // Start with 1 second, doubles each retry
  },
  removeOnComplete: {
    count: 100, // Keep last 100 completed jobs
    age: 24 * 60 * 60, // Keep for 24 hours
  },
  removeOnFail: false, // Don't remove failed jobs (for debugging/retry)
};

// Delay of a dependent re-sync (a page that lists a changed record): long enough for
// a burst (an import, several quick edits, a cascade) to settle into one sync
export const DEPENDENT_SYNC_DELAY_MS = 10_000;

// Retries of targets that failed with a transient provider error: the first after
// 30 s, then 1, 2, 4 and 8 minutes, so a provider incident has time to pass
export const SYNC_RETRY_JOB_OPTIONS = {
  ...DEFAULT_JOB_OPTIONS,
  delay: 30_000,
  backoff: { type: 'exponential' as const, delay: 30_000 },
};

// A new page's collection is created by its first sync, which can wait behind a busy
// queue: the rule is retried every minute for half an hour
export const COLLECTION_RULE_JOB_OPTIONS = {
  ...DEFAULT_JOB_OPTIONS,
  attempts: 30,
  backoff: { type: 'fixed' as const, delay: 60_000 },
};

// Redis connection configuration
export const REDIS_CONFIG = {
  host: process.env.REDIS_HOST || 'localhost',
  // Dev Redis; 6379 belongs to pim-project's Redis on the same machine
  port: parseInt(process.env.REDIS_PORT || '6380', 10),
  password: process.env.REDIS_PASSWORD || undefined,
};
