import { checkDrafts, replaceKey } from './content-draft-checks';
import {
  fakePrisma,
  parseDraft,
  type DraftRequest,
  type FakeNode,
} from './content-draft.fake-prisma';

const T = 't1';
const OTHER = 't2';
const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const LIMITS = { seoTitleMax: 70, seoDescriptionMax: 160 };
const at = new Date('2026-12-01T10:00:00Z');

const node = (
  n: number,
  name: string,
  parentId: string | null,
  position: number,
  tenantId = T,
): FakeNode => ({
  id: id(n),
  tenantId,
  name,
  slug: name.toLowerCase().replace(/ /g, '-'),
  parentId,
  position,
  updatedAt: at,
});

// Skärm › Apple › (iPhone 15, iPhone 14); a page of another tenant
const nodes = [
  node(1, 'Skärm', null, 0),
  node(2, 'Apple', id(1), 0),
  node(3, 'iPhone 15', id(2), 1),
  node(4, 'iPhone 14', id(2), 0),
  node(9, 'Foreign', null, 0, OTHER),
];
const prisma = fakePrisma({
  nodes,
  groups: [{ id: id(20), tenantId: T }],
  types: [{ id: id(30), tenantId: OTHER }],
});

const create = (
  name: string,
  parentId: string | null,
  key?: string,
  extra: Record<string, unknown> = {},
): DraftRequest => ({
  action: 'createNode',
  ...(key && { key }),
  node: { name, parentId, ...extra },
});

const run = (incoming: DraftRequest[], existing: DraftRequest[] = []) =>
  checkDrafts(
    prisma,
    T,
    existing.map(parseDraft).map((payload) => ({
      key: payload.action === 'createNode' ? (payload.key ?? null) : null,
      payload,
    })),
    incoming.map(parseDraft),
    LIMITS,
  );

describe('checkDrafts', () => {
  it('accepts a new tree: a page under a page drafted before it, then the list ordered', async () => {
    const { errors, checked } = await run([
      create('Samsung', id(1), 'samsung'),
      create('Galaxy S24', 'draft:samsung', 's24'),
      {
        action: 'reorderNodes',
        parentId: id(1),
        nodeIds: ['draft:samsung', id(2)],
      },
      {
        action: 'setCollectionRule',
        nodeId: 'draft:s24',
        provider: 'shopify',
        matchPolicy: 'all',
        rules: [{ column: 'tag', relation: 'equals', condition: 'Galaxy S24' }],
      },
    ]);
    expect(errors).toEqual([]);
    expect(checked).toHaveLength(4);
  });

  it('refuses pages, groups and types of another tenant or that do not exist', async () => {
    const { errors } = await run([
      create('X', id(9)),
      create('Y', id(1), undefined, {
        nodeGroupId: id(20),
        nodeTypeId: id(30),
      }),
    ]);
    expect(errors).toEqual([
      `draft 1 (createNode): parent ${id(9)} not found`,
      `draft 2 (createNode): page type ${id(30)} not found`,
    ]);
  });

  it('refuses a reference to a page drafted later or never', async () => {
    const { errors } = await run([
      create('Galaxy S24', 'draft:samsung'),
      create('Samsung', id(1), 'samsung'),
    ]);
    expect(errors).toEqual([
      'draft 1 (createNode): parent draft:samsung is no page drafted before this one',
    ]);
  });

  it('refuses taken slugs, in the tenant and in the set, and a key used twice', async () => {
    const { errors } = await run(
      [
        create('iPhone 15', id(2)),
        create('Nytt', id(2), 'a'),
        create('Nytt 2', id(2), 'a', { slug: 'nytt' }),
      ],
      [create('Nytt', id(1))],
    );
    expect(errors).toEqual([
      'draft 1 (createNode): slug "iphone-15" is taken',
      'draft 2 (createNode): slug "nytt" is taken',
      'draft 3 (createNode): key "a" is already used in this change set; slug "nytt" is taken',
    ]);
  });

  it('a reorder names exactly the list: its pages now plus the set’s new ones', async () => {
    const { errors } = await run([
      create('iPhone 16', id(2), 'i16'),
      {
        action: 'reorderNodes',
        parentId: id(2),
        nodeIds: ['draft:i16', id(3)],
      },
      {
        action: 'reorderNodes',
        parentId: id(2),
        nodeIds: ['draft:i16', id(3), id(4), id(1)],
      },
    ]);
    expect(errors).toEqual([
      'draft 2 (reorderNodes): the list also has iPhone 14',
      'draft 3 (reorderNodes): not in this list: Skärm',
    ]);
  });

  it('a new page of a reordered list needs a key', async () => {
    const { errors } = await run([
      create('iPhone 16', id(2)),
      { action: 'reorderNodes', parentId: id(2), nodeIds: [id(3), id(4)] },
    ]);
    expect(errors).toEqual([
      'draft 2 (reorderNodes): new pages of this list need a key to be ordered: iPhone 16',
    ]);
  });

  it('records an update’s base and refuses two updates of a page in one request', async () => {
    const update = (title: string): DraftRequest => ({
      action: 'updateNode',
      nodeId: id(3),
      changes: { title },
    });
    const first = await run([update('A')]);
    expect(first.errors).toEqual([]);
    expect(first.checked[0]).toMatchObject({
      baseUpdatedAt: at,
      nodeId: id(3),
    });

    const second = await run([update('A'), update('B')]);
    expect(second.errors).toEqual([
      'draft 2 (updateNode): the request updates this page twice; combine the changes',
    ]);
  });

  it('refuses two collection rules for a page and provider in one request', async () => {
    const rule = (nodeId: string): DraftRequest => ({
      action: 'setCollectionRule',
      nodeId,
      provider: 'shopify',
      matchPolicy: 'all',
      rules: [{ column: 'tag', relation: 'equals', condition: 'x' }],
    });
    const { errors } = await run([rule(id(3)), rule(id(2)), rule(id(3))]);
    expect(errors).toEqual([
      "draft 3 (setCollectionRule): the request sets this page's shopify rule twice; keep one",
    ]);
  });

  it('names what a later draft replaces: updates and rules, never new pages or orders', () => {
    const [update, rule, newPage] = [
      { action: 'updateNode', nodeId: id(3), changes: { title: 'A' } },
      {
        action: 'setCollectionRule',
        nodeId: id(3),
        provider: 'shopify',
        matchPolicy: 'all',
        rules: [{ column: 'tag', relation: 'equals', condition: 'x' }],
      },
      create('New', id(2)),
    ].map((draft) => parseDraft(draft as DraftRequest));
    expect(replaceKey(update)).toBe(`updateNode:${id(3)}`);
    expect(replaceKey(rule)).toBe(`setCollectionRule:${id(3)}:shopify`);
    expect(replaceKey(newPage)).toBeNull();
  });

  it('warns, without refusing, when SEO texts are longer than the guidelines', async () => {
    const { errors, checked } = await run([
      create('Long', id(2), undefined, {
        seoTitle: 'x'.repeat(71),
        seoDescription: 'y'.repeat(160),
      }),
    ]);
    expect(errors).toEqual([]);
    expect(checked[0].warnings).toEqual([
      'SEO title is 71 characters (guideline: 70)',
    ]);
  });
});
