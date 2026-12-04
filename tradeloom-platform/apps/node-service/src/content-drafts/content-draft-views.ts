import { DRAFT_REF_PREFIX, PrismaService } from '@app/shared';
import type { ContentDraftInput, ContentDraftView } from '@app/shared';

interface PageName {
  name: string;
  parentId: string | null;
}

const NEW = '(new) ';
/** Page fields that hold an id, and the table it names */
const REF_FIELDS = {
  parentId: 'page',
  entityId: 'entity',
  nodeGroupId: 'group',
  nodeTypeId: 'type',
} as const;
type RefField = keyof typeof REF_FIELDS;
const isRefField = (field: string): field is RefField => field in REF_FIELDS;
// A deeper chain is a data error (a cycle); the path stops there
const MAX_DEPTH = 30;

/**
 * What each draft changes, by name: a new page's parent path, an update's current
 * values, a reorder's list before and after, and the ids in a page's fields (parent,
 * entity, page group, page type) by name. Reads the pages the drafts name and
 * their ancestors, in the tenant only, a few queries per call.
 */
export async function draftViews(
  prisma: PrismaService,
  tenantId: string,
  stored: {
    key: string | null;
    nodeId: string | null;
    payload: ContentDraftInput;
  }[],
): Promise<ContentDraftView[]> {
  const drafts = withCreatedPages(stored);
  const pages = new Map<string, PageName>();
  const newPages = new Map<string, { name: string; parent: string | null }>();
  for (const { payload } of drafts) {
    if (payload.action === 'createNode' && payload.key) {
      newPages.set(payload.key, {
        name: payload.node.name,
        parent: payload.node.parentId ?? null,
      });
    }
  }

  // The pages named, the lists reordered, then their ancestors round by round
  const wanted = new Set<string>();
  const listParents = new Set<string | null>();
  const want = (value?: string | null) => {
    if (value && !value.startsWith(DRAFT_REF_PREFIX)) wanted.add(value);
  };
  for (const { payload } of drafts) {
    if (payload.action === 'createNode') want(payload.node.parentId);
    if (payload.action === 'updateNode') {
      want(payload.nodeId);
      want(payload.changes.parentId);
    }
    if (payload.action === 'setCollectionRule') want(payload.nodeId);
    if (payload.action === 'reorderNodes') {
      payload.nodeIds.forEach(want);
      if (!payload.parentId?.startsWith(DRAFT_REF_PREFIX)) {
        listParents.add(payload.parentId);
      }
    }
  }
  const lists = await loadLists(prisma, tenantId, listParents);
  for (let depth = 0; depth < MAX_DEPTH && wanted.size > 0; depth++) {
    const rows = await prisma.node.findMany({
      where: { tenantId, id: { in: [...wanted] } },
      select: { id: true, name: true, parentId: true },
    });
    wanted.clear();
    for (const row of rows) {
      pages.set(row.id, { name: row.name, parentId: row.parentId });
      if (row.parentId && !pages.has(row.parentId)) wanted.add(row.parentId);
    }
  }
  const currentValues = await loadCurrentValues(prisma, tenantId, drafts);
  const lookupNames = await loadLookupNames(
    prisma,
    tenantId,
    drafts,
    currentValues,
  );

  const nameOf = (ref: string): string => {
    if (ref.startsWith(DRAFT_REF_PREFIX)) {
      const page = newPages.get(ref.slice(DRAFT_REF_PREFIX.length));
      return page ? NEW + page.name : ref;
    }
    return pages.get(ref)?.name ?? ref;
  };
  const pathTo = (ref: string | null): string[] => {
    const path: string[] = [];
    let current = ref;
    for (let depth = 0; current && depth < MAX_DEPTH; depth++) {
      path.unshift(nameOf(current));
      current = current.startsWith(DRAFT_REF_PREFIX)
        ? (newPages.get(current.slice(DRAFT_REF_PREFIX.length))?.parent ?? null)
        : (pages.get(current)?.parentId ?? null);
    }
    return path;
  };
  // The ids among a page's field values, by name (another tenant's id stays unnamed)
  const namesIn = (...valueSets: Record<string, unknown>[]) => {
    const names: Record<string, string> = {};
    for (const values of valueSets) {
      for (const [field, value] of Object.entries(values)) {
        if (!isRefField(field) || typeof value !== 'string') continue;
        const name =
          REF_FIELDS[field] === 'page' ? nameOf(value) : lookupNames.get(value);
        if (name && name !== value) names[value] = name;
      }
    }
    return names;
  };

  return drafts.map(({ payload }) => {
    const view: ContentDraftView = {
      pageName: null,
      parentPath: [],
      current: {},
      before: [],
      after: [],
      names: {},
    };
    switch (payload.action) {
      case 'createNode':
        view.parentPath = pathTo(payload.node.parentId ?? null);
        view.names = namesIn(payload.node);
        break;
      case 'updateNode':
        view.pageName = nameOf(payload.nodeId);
        view.parentPath = pathTo(pages.get(payload.nodeId)?.parentId ?? null);
        view.current = currentValues.get(payload.nodeId) ?? {};
        view.names = namesIn(view.current, payload.changes);
        break;
      case 'reorderNodes':
        view.parentPath = pathTo(payload.parentId);
        view.before = (lists.get(payload.parentId) ?? []).map(
          (child) => child.name,
        );
        view.after = payload.nodeIds.map(nameOf);
        break;
      case 'setCollectionRule':
        view.pageName = nameOf(payload.nodeId);
        break;
    }
    return view;
  });
}

/**
 * After approval, "draft:<key>" names the page the create made (its nodeId), so an
 * applied set shows real pages, not "(new)" ones.
 */
function withCreatedPages(
  drafts: {
    key: string | null;
    nodeId: string | null;
    payload: ContentDraftInput;
  }[],
): { key: string | null; payload: ContentDraftInput }[] {
  const created = new Map<string, string>();
  for (const draft of drafts) {
    if (draft.payload.action === 'createNode' && draft.key && draft.nodeId) {
      created.set(DRAFT_REF_PREFIX + draft.key, draft.nodeId);
    }
  }
  if (created.size === 0) return drafts;
  const real = <T extends string | null | undefined>(ref: T): T | string =>
    (ref && created.get(ref)) ?? ref;
  return drafts.map(({ key, payload }) => {
    switch (payload.action) {
      case 'createNode':
        return {
          key,
          payload: {
            ...payload,
            node: { ...payload.node, parentId: real(payload.node.parentId) },
          },
        };
      case 'reorderNodes':
        return {
          key,
          payload: {
            ...payload,
            parentId: real(payload.parentId),
            nodeIds: payload.nodeIds.map(real),
          },
        };
      case 'setCollectionRule':
        return { key, payload: { ...payload, nodeId: real(payload.nodeId) } };
      default:
        return { key, payload };
    }
  });
}

/** Each reordered list as it is now, first shown first. */
async function loadLists(
  prisma: PrismaService,
  tenantId: string,
  parents: Set<string | null>,
): Promise<Map<string | null, { name: string }[]>> {
  const lists = new Map<string | null, { name: string }[]>();
  await Promise.all(
    [...parents].map(async (parentId) => {
      const children = await prisma.node.findMany({
        where: { tenantId, parentId },
        orderBy: [{ position: 'desc' }, { id: 'asc' }],
        select: { name: true },
      });
      lists.set(parentId, children);
    }),
  );
  return lists;
}

/** An update's changed fields as the page has them now. */
async function loadCurrentValues(
  prisma: PrismaService,
  tenantId: string,
  drafts: { payload: ContentDraftInput }[],
): Promise<Map<string, Record<string, unknown>>> {
  const updates = drafts.flatMap(({ payload }) =>
    payload.action === 'updateNode' ? [payload] : [],
  );
  if (updates.length === 0) return new Map();
  const rows = await prisma.node.findMany({
    where: { tenantId, id: { in: updates.map((update) => update.nodeId) } },
  });
  const byId = new Map(rows.map((row) => [row.id, row]));
  return new Map(
    updates.map((update) => {
      const row = byId.get(update.nodeId) as
        Record<string, unknown> | undefined;
      const current: Record<string, unknown> = {};
      for (const field of Object.keys(update.changes)) {
        current[field] = row?.[field] ?? null;
      }
      return [update.nodeId, current];
    }),
  );
}

/** The entities, page groups and page types the drafts' fields name, by id. */
async function loadLookupNames(
  prisma: PrismaService,
  tenantId: string,
  drafts: { payload: ContentDraftInput }[],
  currentValues: Map<string, Record<string, unknown>>,
): Promise<Map<string, string>> {
  const ids = {
    entity: new Set<string>(),
    group: new Set<string>(),
    type: new Set<string>(),
  };
  const collect = (values: Record<string, unknown>) => {
    for (const [field, value] of Object.entries(values)) {
      if (!isRefField(field) || typeof value !== 'string') continue;
      const table = REF_FIELDS[field];
      if (table !== 'page') ids[table].add(value);
    }
  };
  for (const { payload } of drafts) {
    if (payload.action === 'createNode') collect(payload.node);
    if (payload.action === 'updateNode') collect(payload.changes);
  }
  currentValues.forEach(collect);
  const [entities, groups, types] = await Promise.all([
    prisma.entity.findMany({
      where: { tenantId, id: { in: [...ids.entity] } },
      select: { id: true, name: true },
    }),
    prisma.nodeGroup.findMany({
      where: { tenantId, id: { in: [...ids.group] } },
      select: { id: true, name: true },
    }),
    prisma.nodeType.findMany({
      where: { tenantId, id: { in: [...ids.type] } },
      select: { id: true, label: true },
    }),
  ]);
  return new Map([
    ...entities.map((row): [string, string] => [row.id, row.name]),
    ...groups.map((row): [string, string] => [row.id, row.name]),
    ...types.map((row): [string, string] => [row.id, row.label]),
  ]);
}
