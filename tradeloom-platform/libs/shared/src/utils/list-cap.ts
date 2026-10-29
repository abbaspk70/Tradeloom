import { Logger } from '@nestjs/common';

const logger = new Logger('ListCap');

/**
 * Upper bound for list endpoints that are not paginated yet. Protects against
 * runaway queries; response shapes stay unchanged. Internal processing (bulk
 * sync, imports, tree building) must not use it — it would silently drop rows.
 */
export const MAX_LIST_RESULTS = 1000;

/** Logs when a capped list query hit the limit (results may be incomplete). */
export function capped<T>(rows: T[], what: string): T[] {
  if (rows.length >= MAX_LIST_RESULTS) {
    logger.warn(
      `${what} returned ${rows.length} rows (cap ${MAX_LIST_RESULTS}); results may be truncated`,
    );
  }
  return rows;
}
