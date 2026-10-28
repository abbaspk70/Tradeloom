import { z } from 'zod';

// Zod-only module: no NestJS or class-validator imports, so it can move into a
// framework-agnostic contracts package shared with the frontend.

export const PROVIDERS = ['shopify', 'woocommerce'] as const;
export const ProviderSchema = z.enum(PROVIDERS);

export const SYNC_RESOURCE_STATUSES = [
  'pending',
  'syncing',
  'synced',
  'failed',
  'unsyncing',
  'deleted',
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

/** List page size from a query string; lists are capped at 100. */
export const QueryLimitSchema = z.coerce.number().int().min(1).max(100);
