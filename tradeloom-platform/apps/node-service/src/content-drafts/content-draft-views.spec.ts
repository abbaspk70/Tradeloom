import { draftViews } from './content-draft-views';
import {
  fakePrisma,
  parseDraft,
  type DraftRequest,
  type FakeNode,
} from './content-draft.fake-prisma';

const T = 't1';
const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const node = (
  n: number,
  name: string,
  parentId: string | null,
  position: number,
  extra: Partial<FakeNode> & Record<string, unknown> = {},
): FakeNode => ({
  id: id(n),
  tenantId: T,
  name,
  slug: name,
  parentId,
  position,
  updatedAt: new Date(),
  ...extra,
});

describe('draftViews', () => {
  const prisma = fakePrisma({
    nodes: [
      node(1, 'Skärm', null, 0),
      node(2, 'Apple', id(1), 0),
      node(3, 'iPhone 15', id(2), 1, { title: 'Old title' }),
      node(4, 'iPhone 14', id(2), 0),
      { ...node(5, 'Elsewhere', null, 0), tenantId: 't2' },
    ],
    entities: [
      { id: id(10), tenantId: T, name: 'Galaxy S24' },
      { id: id(11), tenantId: 't2', name: 'Foreign device' },
    ],
    groups: [{ id: id(20), tenantId: T, name: 'Reservdelar' }],
    types: [{ id: id(30), tenantId: T, label: 'Product' }],
  });
  // createdIds: the page each create made, once applied (by position)
  const views = (payloads: DraftRequest[], createdIds: string[] = []) =>
    draftViews(
      prisma,
      T,
      payloads.map(parseDraft).map((payload, index) => ({
        key: payload.action === 'createNode' ? (payload.key ?? null) : null,
        nodeId: createdIds[index] ?? null,
        payload,
      })),
    );

  it('names a new page’s parents, drafted ones marked new', async () => {
    const [samsung, s24] = await views([
      {
        action: 'createNode',
        key: 'samsung',
        node: { name: 'Samsung', parentId: id(1) },
      },
      {
        action: 'createNode',
        node: { name: 'Galaxy S24', parentId: 'draft:samsung' },
      },
    ]);
    expect(samsung.parentPath).toEqual(['Skärm']);
    expect(s24.parentPath).toEqual(['Skärm', '(new) Samsung']);
  });

  it('shows an update’s current values and a reorder before and after', async () => {
    const [update, reorder] = await views([
      { action: 'updateNode', nodeId: id(3), changes: { title: 'New title' } },
      { action: 'reorderNodes', parentId: id(2), nodeIds: [id(4), id(3)] },
    ]);
    expect(update).toMatchObject({
      pageName: 'iPhone 15',
      parentPath: ['Skärm', 'Apple'],
      current: { title: 'Old title' },
    });
    expect(reorder.before).toEqual(['iPhone 15', 'iPhone 14']);
    expect(reorder.after).toEqual(['iPhone 14', 'iPhone 15']);
  });

  it('never names another tenant’s page', async () => {
    const [rule] = await views([
      {
        action: 'setCollectionRule',
        nodeId: id(5),
        provider: 'shopify',
        matchPolicy: 'all',
        rules: [{ column: 'tag', relation: 'equals', condition: 'x' }],
      },
    ]);
    expect(rule.pageName).toBe(id(5));
  });

  it('names the pages an applied set created, not new ones', async () => {
    // Samsung was created as page 2 (Apple's slot in the fake data)
    const [, rule, reorder] = await views(
      [
        {
          action: 'createNode',
          key: 'samsung',
          node: { name: 'Samsung', parentId: id(1) },
        },
        {
          action: 'setCollectionRule',
          nodeId: 'draft:samsung',
          provider: 'shopify',
          matchPolicy: 'all',
          rules: [{ column: 'tag', relation: 'equals', condition: 'x' }],
        },
        {
          action: 'reorderNodes',
          parentId: 'draft:samsung',
          nodeIds: [id(3), id(4)],
        },
      ],
      [id(2)],
    );
    expect(rule.pageName).toBe('Apple');
    expect(reorder.parentPath).toEqual(['Skärm', 'Apple']);
    expect(reorder.before).toEqual(['iPhone 15', 'iPhone 14']);
  });

  it('names the ids in a page’s fields, never another tenant’s', async () => {
    const [create, update] = await views([
      {
        action: 'createNode',
        node: {
          name: 'Galaxy S24',
          parentId: id(2),
          entityId: id(10),
          nodeGroupId: id(20),
          nodeTypeId: id(30),
        },
      },
      {
        action: 'updateNode',
        nodeId: id(3),
        changes: { parentId: id(1), entityId: id(11) },
      },
    ]);
    expect(create.names).toEqual({
      [id(2)]: 'Apple',
      [id(10)]: 'Galaxy S24',
      [id(20)]: 'Reservdelar',
      [id(30)]: 'Product',
    });
    // The update's current parent (Apple) and new parent (Skärm); the foreign entity unnamed
    expect(update.names).toEqual({ [id(2)]: 'Apple', [id(1)]: 'Skärm' });
  });
});
