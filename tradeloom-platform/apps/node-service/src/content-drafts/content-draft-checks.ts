import { Prisma } from '@prisma/client';
import {
  DRAFT_REF_PREFIX,
  PrismaService,
  toSlug,
  draftMessage,
} from '@app/shared';
import type {
  ContentDraftInput,
  CreateNodeDraft,
  SaveContentGuidelinesDto,
} from '@app/shared';

/** A draft already in the change set, as stored. */
export interface StoredDraft {
  key: string | null;
  payload: ContentDraftInput;
}

/** A submitted draft that passed the checks, with what is stored next to it. */
export interface CheckedDraft {
  input: ContentDraftInput;
  warnings: string[];
  /** updateNode: the page's updatedAt now, to tell later edits from the draft's */
  baseUpdatedAt: Date | null;
  /** The page an update or rule is for, when it exists already */
  nodeId: string | null;
}

type Limits = Pick<
  SaveContentGuidelinesDto,
  'seoTitleMax' | 'seoDescriptionMax'
>;

const nodeLookupSelect = {
  id: true,
  name: true,
  slug: true,
  parentId: true,
  updatedAt: true,
} satisfies Prisma.NodeSelect;
type NodeLookup = Prisma.NodeGetPayload<{ select: typeof nodeLookupSelect }>;

/** A page a createNode draft of the set will create */
interface NewPage {
  key: string | null;
  name: string;
  /** Its parent as drafted: an id, "draft:<key>" or null */
  parent: string | null;
}

const isRef = (value: string) => value.startsWith(DRAFT_REF_PREFIX);

/**
 * What a draft changes, for drafts a later one replaces: a page's update, a page's
 * collection rule on one provider. New pages and list orders are never replaced
 * (other drafts of the set refer to them by position and key).
 */
export function replaceKey(draft: ContentDraftInput): string | null {
  switch (draft.action) {
    case 'updateNode':
      return `updateNode:${draft.nodeId}`;
    case 'setCollectionRule':
      return `setCollectionRule:${draft.nodeId}:${draft.provider}`;
    default:
      return null;
  }
}
const refKey = (value: string) => value.slice(DRAFT_REF_PREFIX.length);
const slugOf = (draft: CreateNodeDraft) =>
  draft.node.slug || toSlug(draft.node.name);

/**
 * Checks what can be checked without writing (docs/design/content-agent.md, design
 * 2): every page, entity, group and type named exists in the tenant, a draft names
 * only new pages drafted before it, slugs are free, one update and one collection
 * rule per page and provider, a reorder names exactly the list's pages. `existing`
 * leaves out the drafts the incoming ones replace. Errors refuse the whole request; SEO text longer
 * than the guidelines allow is a warning.
 */
export async function checkDrafts(
  prisma: PrismaService,
  tenantId: string,
  existing: StoredDraft[],
  incoming: ContentDraftInput[],
  limits: Limits,
): Promise<{ errors: string[]; checked: CheckedDraft[] }> {
  const data = await loadReferenced(prisma, tenantId, [
    ...existing.map((draft) => draft.payload),
    ...incoming,
  ]);
  const errors: string[] = [];
  const checked: CheckedDraft[] = [];

  // The set's pages and updates so far, in order
  const newPages = new Map<string, NewPage>();
  const unkeyedNewPages: NewPage[] = [];
  const draftedSlugs = new Set<string>();
  const replaced = new Set<string>();
  const remember = (draft: ContentDraftInput) => {
    if (draft.action === 'createNode') {
      const page = {
        key: draft.key ?? null,
        name: draft.node.name,
        parent: draft.node.parentId ?? null,
      };
      if (draft.key) newPages.set(draft.key, page);
      else unkeyedNewPages.push(page);
      draftedSlugs.add(slugOf(draft));
    }
    const key = replaceKey(draft);
    if (key) replaced.add(key);
  };
  existing.forEach((draft) => remember(draft.payload));

  incoming.forEach((draft, index) => {
    const problems: string[] = [];
    const nodeRef = (value: string, what: string) => {
      if (isRef(value)) {
        if (!newPages.has(refKey(value))) {
          problems.push(`${what} ${value} is no page drafted before this one`);
        }
      } else if (!data.nodes.has(value)) {
        problems.push(`${what} ${value} not found`);
      }
    };
    const lookups = (fields: {
      entityId?: string | null;
      nodeGroupId?: string | null;
      nodeTypeId?: string | null;
    }) => {
      if (fields.entityId && !data.entityIds.has(fields.entityId))
        problems.push(`entity ${fields.entityId} not found`);
      if (fields.nodeGroupId && !data.groupIds.has(fields.nodeGroupId))
        problems.push(`page group ${fields.nodeGroupId} not found`);
      if (fields.nodeTypeId && !data.typeIds.has(fields.nodeTypeId))
        problems.push(`page type ${fields.nodeTypeId} not found`);
    };
    const warnings = seoWarnings(
      draft.action === 'createNode'
        ? draft.node
        : draft.action === 'updateNode'
          ? draft.changes
          : {},
      limits,
    );
    let baseUpdatedAt: Date | null = null;
    let nodeId: string | null = null;

    switch (draft.action) {
      case 'createNode': {
        if (draft.key && newPages.has(draft.key)) {
          problems.push(
            `key "${draft.key}" is already used in this change set`,
          );
        }
        if (draft.node.parentId) nodeRef(draft.node.parentId, 'parent');
        lookups(draft.node);
        const slug = slugOf(draft);
        if (data.takenSlugs.has(slug) || draftedSlugs.has(slug)) {
          problems.push(`slug "${slug}" is taken`);
        }
        break;
      }
      case 'updateNode': {
        const node = data.nodes.get(draft.nodeId);
        nodeRef(draft.nodeId, 'page');
        if (replaced.has(replaceKey(draft) ?? '')) {
          problems.push(
            'the request updates this page twice; combine the changes',
          );
        }
        if (draft.changes.parentId) nodeRef(draft.changes.parentId, 'parent');
        lookups(draft.changes);
        const slug = draft.changes.slug;
        if (
          slug &&
          slug !== node?.slug &&
          (data.takenSlugs.has(slug) || draftedSlugs.has(slug))
        ) {
          problems.push(`slug "${slug}" is taken`);
        }
        baseUpdatedAt = node?.updatedAt ?? null;
        nodeId = draft.nodeId;
        break;
      }
      case 'reorderNodes': {
        if (draft.parentId) nodeRef(draft.parentId, 'parent');
        draft.nodeIds.forEach((id) => nodeRef(id, 'page'));
        problems.push(
          ...listProblems(draft.parentId, draft.nodeIds, data, [
            ...newPages.values(),
            ...unkeyedNewPages,
          ]),
        );
        break;
      }
      case 'setCollectionRule': {
        nodeRef(draft.nodeId, 'page');
        if (replaced.has(replaceKey(draft) ?? '')) {
          problems.push(
            `the request sets this page's ${draft.provider} rule twice; keep one`,
          );
        }
        nodeId = isRef(draft.nodeId) ? null : draft.nodeId;
        break;
      }
    }

    if (problems.length > 0) {
      errors.push(
        `draft ${index + 1} (${draft.action}): ${problems.join('; ')}`,
      );
    }
    checked.push({ input: draft, warnings, baseUpdatedAt, nodeId });
    remember(draft);
  });

  return { errors, checked };
}

/** A reorder must name every page of the list once: the list now plus the set's new pages. */
function listProblems(
  parentId: string | null,
  nodeIds: string[],
  data: Referenced,
  newPages: NewPage[],
): string[] {
  const problems: string[] = [];
  if (new Set(nodeIds).size !== nodeIds.length) {
    problems.push('a page is named twice');
  }
  const expected = new Set<string>(
    parentId && isRef(parentId) ? [] : (data.children.get(parentId) ?? []),
  );
  for (const page of newPages) {
    if (page.key && page.parent === parentId) {
      expected.add(DRAFT_REF_PREFIX + page.key);
    }
  }
  const unkeyed = newPages.filter(
    (page) => !page.key && page.parent === parentId,
  );
  if (unkeyed.length > 0) {
    problems.push(
      `new pages of this list need a key to be ordered: ${unkeyed.map((page) => page.name).join(', ')}`,
    );
  }
  const given = new Set(nodeIds);
  const missing = [...expected].filter((id) => !given.has(id));
  const extra = nodeIds.filter((id) => !expected.has(id));
  const name = (id: string) =>
    isRef(id) ? id : (data.nodes.get(id)?.name ?? id);
  if (missing.length > 0) {
    problems.push(`the list also has ${missing.map(name).join(', ')}`);
  }
  if (extra.length > 0) {
    problems.push(`not in this list: ${extra.map(name).join(', ')}`);
  }
  return problems;
}

function seoWarnings(
  texts: { seoTitle?: string | null; seoDescription?: string | null },
  limits: Limits,
): string[] {
  const warnings: string[] = [];
  if (texts.seoTitle && texts.seoTitle.length > limits.seoTitleMax) {
    warnings.push(
      draftMessage('seoTitleLong', {
        length: String(texts.seoTitle.length),
        max: String(limits.seoTitleMax),
      }),
    );
  }
  if (
    texts.seoDescription &&
    texts.seoDescription.length > limits.seoDescriptionMax
  ) {
    warnings.push(
      draftMessage('seoDescriptionLong', {
        length: String(texts.seoDescription.length),
        max: String(limits.seoDescriptionMax),
      }),
    );
  }
  return warnings;
}

interface Referenced {
  nodes: Map<string, NodeLookup>;
  entityIds: Set<string>;
  groupIds: Set<string>;
  typeIds: Set<string>;
  takenSlugs: Set<string>;
  /** Children ids of each reordered list's parent (null: the top level) */
  children: Map<string | null, string[]>;
}

/** Everything the drafts name, loaded in one query per table, in the tenant only. */
async function loadReferenced(
  prisma: PrismaService,
  tenantId: string,
  drafts: ContentDraftInput[],
): Promise<Referenced> {
  const nodeIds = new Set<string>();
  const entityIds = new Set<string>();
  const groupIds = new Set<string>();
  const typeIds = new Set<string>();
  const slugs = new Set<string>();
  const listParents = new Set<string | null>();
  const addNode = (value?: string | null) => {
    if (value && !isRef(value)) nodeIds.add(value);
  };
  const addLookups = (fields: {
    entityId?: string | null;
    nodeGroupId?: string | null;
    nodeTypeId?: string | null;
  }) => {
    if (fields.entityId) entityIds.add(fields.entityId);
    if (fields.nodeGroupId) groupIds.add(fields.nodeGroupId);
    if (fields.nodeTypeId) typeIds.add(fields.nodeTypeId);
  };
  for (const draft of drafts) {
    switch (draft.action) {
      case 'createNode':
        addNode(draft.node.parentId);
        addLookups(draft.node);
        slugs.add(slugOf(draft));
        break;
      case 'updateNode':
        addNode(draft.nodeId);
        addNode(draft.changes.parentId);
        addLookups(draft.changes);
        if (draft.changes.slug) slugs.add(draft.changes.slug);
        break;
      case 'reorderNodes':
        addNode(draft.parentId);
        draft.nodeIds.forEach(addNode);
        if (!draft.parentId || !isRef(draft.parentId)) {
          listParents.add(draft.parentId);
        }
        break;
      case 'setCollectionRule':
        addNode(draft.nodeId);
        break;
    }
  }

  const parentIds = [...listParents].filter((id): id is string => id !== null);
  const [nodes, entities, groups, types, taken, children] = await Promise.all([
    prisma.node.findMany({
      where: { tenantId, id: { in: [...nodeIds] } },
      select: nodeLookupSelect,
    }),
    prisma.entity.findMany({
      where: { tenantId, id: { in: [...entityIds] } },
      select: { id: true },
    }),
    prisma.nodeGroup.findMany({
      where: { tenantId, id: { in: [...groupIds] } },
      select: { id: true },
    }),
    prisma.nodeType.findMany({
      where: { tenantId, id: { in: [...typeIds] } },
      select: { id: true },
    }),
    prisma.node.findMany({
      where: { tenantId, slug: { in: [...slugs] } },
      select: { slug: true },
    }),
    listParents.size === 0
      ? Promise.resolve([])
      : prisma.node.findMany({
          where: {
            tenantId,
            OR: [
              ...(parentIds.length > 0
                ? [{ parentId: { in: parentIds } }]
                : []),
              ...(listParents.has(null) ? [{ parentId: null }] : []),
            ],
          },
          select: { id: true, parentId: true },
        }),
  ]);

  const childrenByParent = new Map<string | null, string[]>();
  for (const parent of listParents) childrenByParent.set(parent, []);
  for (const child of children) {
    childrenByParent.get(child.parentId)?.push(child.id);
  }
  return {
    nodes: new Map(nodes.map((node) => [node.id, node])),
    entityIds: new Set(entities.map((row) => row.id)),
    groupIds: new Set(groups.map((row) => row.id)),
    typeIds: new Set(types.map((row) => row.id)),
    takenSlugs: new Set(taken.map((row) => row.slug)),
    children: childrenByParent,
  };
}
