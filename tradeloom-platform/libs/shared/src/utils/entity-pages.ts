import type { Prisma } from '@prisma/client';

/**
 * An entity's active pages (nodes) of every group, as a device's repair page or a
 * repair links them ("Skal till iPhone 15"): one list per node type key, in node
 * group order then page order. A type, not an interface: sync data must stay a Record.
 */
export type EntityPage = {
  id: string;
  name: string;
  slug: string;
  title: string | null;
  nodeGroup: { name: string } | null;
};
export type EntityPages = Record<string, EntityPage[]>;

export const entityPageSelect = {
  id: true,
  name: true,
  slug: true,
  title: true,
  nodeType: { select: { key: true } },
  nodeGroup: { select: { name: true } },
} satisfies Prisma.NodeSelect;

export const entityPageOrder = [
  { nodeGroup: { position: 'desc' } },
  { position: 'desc' },
  { id: 'asc' },
] satisfies Prisma.NodeOrderByWithRelationInput[];

type EntityPageRow = Prisma.NodeGetPayload<{ select: typeof entityPageSelect }>;

/** The rows by node type key, without the page that sends them; untyped pages are left out. */
export function toEntityPages(
  rows: EntityPageRow[],
  exceptId?: string,
): EntityPages {
  const pages: EntityPages = {};
  for (const row of rows) {
    if (!row.nodeType || row.id === exceptId) continue;
    (pages[row.nodeType.key] ??= []).push({
      id: row.id,
      name: row.name,
      slug: row.slug,
      title: row.title,
      nodeGroup: row.nodeGroup ? { name: row.nodeGroup.name } : null,
    });
  }
  return pages;
}
