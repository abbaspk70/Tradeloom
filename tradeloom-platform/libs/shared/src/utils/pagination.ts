import type { PageQuery, Paginated } from '@tradeloom/contracts';

/** Prisma skip/take for a page. Order by a unique column too, or rows can repeat across pages. */
export function pageArgs(query: PageQuery): { skip: number; take: number } {
  return { skip: (query.page - 1) * query.limit, take: query.limit };
}

/** Wraps one page of rows and the total row count in the paginated response shape. */
export function toPage<T>(
  rows: T[],
  total: number,
  query: PageQuery,
): Paginated<T> {
  return {
    data: rows,
    meta: {
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.ceil(total / query.limit),
    },
  };
}
