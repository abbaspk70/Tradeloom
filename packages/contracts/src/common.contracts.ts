import { z } from 'zod';

// Zod-only module: no NestJS or class-validator imports, so it can move into a
// framework-agnostic contracts package shared with the frontend.

export const PROVIDERS = ['shopify', 'woocommerce'] as const;
export const ProviderSchema = z.enum(PROVIDERS);
export type Provider = z.infer<typeof ProviderSchema>;

export const SYNC_RESOURCE_STATUSES = [
  'pending',
  'syncing',
  'synced',
  'failed',
  'unsyncing',
  'deleted',
  // Nothing was created in the provider (no collection rule template, or a target
  // type the provider adapter does not implement)
  'skipped',
  // The resource was deleted here but the provider rejected the delete; unsync it
  // again from Manual Unsync
  'delete_failed',
] as const;
export const SYNC_JOB_STATUSES = [
  'pending',
  'processing',
  'completed',
  'failed',
] as const;
export const LOG_LEVELS = ['info', 'warning', 'error'] as const;
export const SYNCABLE_RESOURCE_TYPES = ['entity', 'node', 'service'] as const;

/** Free-form identifier such as a resource type key or target type. */
export const KeySchema = z.string().trim().min(1).max(100);

/** Optional non-negative integer from a query string (`?offset=20`). */
export const QueryIntSchema = z.coerce.number().int().min(0);

/**
 * A plain JSON object (not null, not an array), typed as T.
 * Equivalent to class-validator's @IsObject(): keys and values are not checked.
 */
export const jsonObject = <T = Record<string, unknown>>() =>
  z.record(z.string(), z.unknown()) as unknown as z.ZodType<T>;

/**
 * @IsOptional() on a NOT NULL column. class-validator let null through (Prisma then
 * rejected it, or the service fell back to a default); null now means "not provided",
 * so no previously working request starts failing.
 */
export const optionalNotNull = <T extends z.ZodType>(schema: T) =>
  schema.nullish().transform((value) => value ?? undefined);

/** List page size from a query string; lists are capped at 100. */
export const QueryLimitSchema = z.coerce.number().int().min(1).max(100);

/** Response of delete/unlink endpoints. */
export const SuccessResponseSchema = z.object({ success: z.boolean() });
export type SuccessResponse = z.infer<typeof SuccessResponseSchema>;

// ==================== Pagination ====================

/** `?page=1&limit=50` on paginated list endpoints; limit is capped at 100. */
export const PageQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: QueryLimitSchema.default(50),
});
export type PageQuery = z.infer<typeof PageQuerySchema>;

export const PageMetaSchema = z.object({
  total: z.number().int(),
  page: z.number().int(),
  limit: z.number().int(),
  totalPages: z.number().int(),
});
export type PageMeta = z.infer<typeof PageMetaSchema>;

/** Response of a paginated list endpoint: one page of items and the totals. */
export const paginatedResponse = <T extends z.ZodType>(item: T) =>
  z.object({ data: z.array(item), meta: PageMetaSchema });
export interface Paginated<T> {
  data: T[];
  meta: PageMeta;
}
