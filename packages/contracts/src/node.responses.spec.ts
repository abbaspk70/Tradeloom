import {
  NodeResponseSchema,
  NodeTreeNodeResponseSchema,
} from './node.responses';

// Responses arrive as JSON, so build them the way the gateway sends them.
const asJson = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

const created = new Date('2026-10-01T10:00:00Z');
const nodeRow = {
  id: 'n1',
  name: 'iPhone repairs',
  slug: 'iphone-repairs',
  position: 0,
  isActive: true,
  isMenuItem: false,
  isPrimary: false,
  title: null,
  shortDescription: null,
  descriptionHtml: null,
  seoTitle: null,
  seoDescription: null,
  imageAltText: null,
  image: null,
  createdAt: created,
  updatedAt: created,
  tenantId: 't1',
  entityId: 'e1',
  nodeGroupId: 'g1',
  nodeTypeId: null,
  parentId: null,
};

describe('node responses', () => {
  it('accepts a write response with its sync-event relations', () => {
    const result = NodeResponseSchema.safeParse(
      asJson({
        ...nodeRow,
        entity: {
          id: 'e1',
          name: 'iPhone 15',
          slug: 'iphone-15',
          image: null,
          metadata: {},
          position: 0,
          createdAt: created,
          updatedAt: created,
          tenantId: 't1',
          entityTypeId: null,
          parentId: null,
          entityType: null,
          services: [{ id: 's1' }], // not part of the contract; ignored
        },
        nodeGroup: {
          id: 'g1',
          name: 'Repairs',
          iconUrl: null,
          position: 0,
          createdAt: created,
          updatedAt: created,
          tenantId: 't1',
        },
        parent: null,
      }),
    );
    expect(result.error).toBeUndefined();
  });

  it('rejects a boolean flag sent as a string', () => {
    expect(
      NodeResponseSchema.safeParse(asJson({ ...nodeRow, isActive: 'true' }))
        .success,
    ).toBe(false);
  });

  it('checks tree nodes at every depth', () => {
    const tree = {
      ...nodeRow,
      children: [{ ...nodeRow, id: 'n2', children: [] }],
    };
    expect(
      NodeTreeNodeResponseSchema.safeParse(asJson(tree)).error,
    ).toBeUndefined();
  });
});
