import { z } from 'zod';
import { CONTRACT_MESSAGES } from './contract-messages.contracts';
import {
  LogLevelValues,
  ProviderValues,
  SyncJobStatusValues,
  SyncStatusValues,
} from './records.generated';

// Zod-only module: no NestJS or class-validator imports, so it can move into a
// framework-agnostic contracts package shared with the frontend.

// Closed sets are Prisma enums: schema.prisma is the one list (with what each value
// means), generated into records.generated.ts by `npm run contracts:generate`
export const PROVIDERS = ProviderValues;
export const ProviderSchema = z.enum(PROVIDERS);
export type Provider = z.infer<typeof ProviderSchema>;

export const SYNC_RESOURCE_STATUSES = SyncStatusValues;
export const SYNC_JOB_STATUSES = SyncJobStatusValues;
export const LOG_LEVELS = LogLevelValues;
export const SYNCABLE_RESOURCE_TYPES = [
  'entity',
  'node',
  'service',
  'location',
  'trade_in',
] as const;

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
// An image the platform downloads (image-service, Shopify uploads): a web address.
// Empty clears the image.
export const isImageUrl = (value: string): boolean =>
  /^https?:\/\/\S+$/i.test(value.trim());
export const IMAGE_URL_MESSAGE =
  'Image must be a web address (http:// or https://)';
export const ImageUrlSchema = z
  .string()
  .refine(
    (value) => value.trim() === '' || isImageUrl(value),
    IMAGE_URL_MESSAGE,
  );

// One import row's error. `row` counts the request's rows from 1; the frontend turns
// it into the spreadsheet row (the header is row 1)
export const ImportRowErrorSchema = z.object({
  row: z.number().int(),
  error: z.string(),
});
export type ImportRowError = z.infer<typeof ImportRowErrorSchema>;

export const SuccessResponseSchema = z.object({ success: z.boolean() });
export type SuccessResponse = z.infer<typeof SuccessResponseSchema>;

// DELETE ?cascade=true confirms a delete that also removes or unlinks other records
export const DeleteQuerySchema = z.object({
  cascade: z.stringbool().optional(),
});
export type DeleteQuery = z.infer<typeof DeleteQuerySchema>;

// What a delete would take with it (GET /:id/delete-impact), so the UI can say so first
export const DeleteImpactSchema = z.object({
  entities: z.number().int(), // descendant entities removed
  nodes: z.number().int(), // descendant nodes removed
  services: z.number().int(), // services removed
  unlinkedNodes: z.number().int(), // nodes that lose their entity
});
export type DeleteImpact = z.infer<typeof DeleteImpactSchema>;

const countOf = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

/**
 * "Also deletes 3 child entities and 25 services, and unlinks 4 nodes", or null when
 * the delete takes nothing else with it. Used by the 409 and the confirm dialog.
 */
export function describeDeleteImpact(impact: DeleteImpact): string | null {
  const removed = [
    impact.entities &&
      countOf(impact.entities, 'child entity', 'child entities'),
    impact.nodes && countOf(impact.nodes, 'child node', 'child nodes'),
    impact.services && countOf(impact.services, 'service', 'services'),
  ].filter((part): part is string => !!part);
  const parts = [
    removed.length > 0 &&
      `deletes ${removed.slice(0, -1).join(', ')}${removed.length > 1 ? ' and ' : ''}${removed[removed.length - 1]}`,
    impact.unlinkedNodes > 0 &&
      `unlinks ${countOf(impact.unlinkedNodes, 'node', 'nodes')}`,
  ].filter((part): part is string => !!part);
  return parts.length > 0 ? `Also ${parts.join(', and ')}` : null;
}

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

// ISO 4217, e.g. SEK: a price's currency. Stores format the price with it and
// structured data offers it (priceCurrency), so a word such as "kr" is refused.
export const CurrencySchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/, CONTRACT_MESSAGES.currencyCode);
// A shop's currency until its business profile says otherwise
export const DEFAULT_CURRENCY = 'SEK';
