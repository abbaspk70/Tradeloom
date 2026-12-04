import type { z } from 'zod';
import { ContentDraftInputSchema } from '@app/shared';
import type { ContentDraftInput, PrismaService } from '@app/shared';

/** A draft as an API client sends it */
export type DraftRequest = z.input<typeof ContentDraftInputSchema>;

/** The draft as the gateway passes it on, after validation */
export const parseDraft = (request: DraftRequest): ContentDraftInput =>
  ContentDraftInputSchema.parse(request);

/** A page in the fake database */
export interface FakeNode {
  id: string;
  tenantId: string;
  name: string;
  slug: string;
  parentId: string | null;
  position: number;
  updatedAt: Date;
}

/** An entity, page group or page type in the fake database */
interface LookupRow {
  id: string;
  tenantId: string;
  name?: string;
  label?: string;
}

interface Where {
  tenantId?: string;
  id?: { in: string[] } | string;
  slug?: { in: string[] };
  parentId?: string | null | { in: string[] };
  OR?: Where[];
}

function matches(row: FakeNode, where: Where): boolean {
  if (where.tenantId !== undefined && row.tenantId !== where.tenantId)
    return false;
  if (typeof where.id === 'string' && row.id !== where.id) return false;
  if (typeof where.id === 'object' && !where.id.in.includes(row.id))
    return false;
  if (where.slug && !where.slug.in.includes(row.slug)) return false;
  if (where.parentId !== undefined) {
    const parent = where.parentId;
    if (parent !== null && typeof parent === 'object') {
      if (!row.parentId || !parent.in.includes(row.parentId)) return false;
    } else if (row.parentId !== parent) return false;
  }
  if (where.OR && !where.OR.some((part) => matches(row, part))) return false;
  return true;
}

/**
 * The node, entity, group and type reads of the draft checks and views, over
 * in-memory rows, so specs see the tenant filter work.
 */
export function fakePrisma(data: {
  nodes: FakeNode[];
  entities?: LookupRow[];
  groups?: LookupRow[];
  types?: LookupRow[];
}) {
  const idsIn = (rows: LookupRow[] = []) => ({
    findMany: ({
      where,
    }: {
      where: { tenantId: string; id: { in: string[] } };
    }) =>
      Promise.resolve(
        rows
          .filter(
            (row) =>
              row.tenantId === where.tenantId && where.id.in.includes(row.id),
          )
          .map((row) => ({ ...row })),
      ),
  });
  return {
    node: {
      findMany: ({ where, orderBy }: { where: Where; orderBy?: unknown }) => {
        const rows = data.nodes.filter((row) => matches(row, where));
        if (orderBy) rows.sort((a, b) => b.position - a.position);
        return Promise.resolve(rows.map((row) => ({ ...row })));
      },
    },
    entity: idsIn(data.entities),
    nodeGroup: idsIn(data.groups),
    nodeType: idsIn(data.types),
  } as unknown as PrismaService;
}
