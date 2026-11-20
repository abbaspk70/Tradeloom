import {
  EntityAttributeValueResponseSchema,
  EntityResponseSchema,
  EntityTreeNodeResponseSchema,
} from './entity.responses';

// Responses arrive as JSON, so build them the way the gateway sends them.
const asJson = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

const entityRow = {
  id: 'e1',
  name: 'iPhone 15',
  slug: 'iphone-15',
  image: null,
  imageAltText: null,
  metadata: { color: 'black' },
  position: 0,
  createdAt: new Date('2026-10-01T10:00:00Z'),
  updatedAt: new Date('2026-10-02T10:00:00Z'),
  tenantId: 't1',
  entityTypeId: null,
  parentId: null,
};

describe('entity responses', () => {
  it('accepts a list row with flattened variants (dates as ISO strings)', () => {
    const variant = {
      id: 'v1',
      name: '128 GB',
      slug: '128-gb',
      position: 0,
      createdAt: new Date('2026-10-01T10:00:00Z'),
      updatedAt: new Date('2026-10-01T10:00:00Z'),
      tenantId: 't1',
    };
    const result = EntityResponseSchema.safeParse(
      asJson({ ...entityRow, variants: [variant], entityVariants: undefined }),
    );
    expect(result.error).toBeUndefined();
  });

  it('accepts a write response with entityType and parent', () => {
    const result = EntityResponseSchema.safeParse(
      asJson({
        ...entityRow,
        entityType: null,
        parent: { id: 'p1', name: 'Apple', slug: 'apple', image: null },
      }),
    );
    expect(result.error).toBeUndefined();
  });

  it('rejects a shape change such as a renamed column', () => {
    const { slug: _slug, ...withoutSlug } = entityRow;
    expect(
      EntityResponseSchema.safeParse(asJson({ ...withoutSlug, handle: 'x' }))
        .success,
    ).toBe(false);
  });

  it('checks tree nodes at every depth', () => {
    const tree = {
      ...entityRow,
      children: [
        { ...entityRow, id: 'e2', children: [{ ...entityRow, id: 'e3' }] },
      ],
    };
    const result = EntityTreeNodeResponseSchema.safeParse(asJson(tree));
    // e3 has no children array
    expect(result.error?.issues[0]?.path).toEqual([
      'children',
      0,
      'children',
      0,
      'children',
    ]);
  });

  it('accepts an attribute value assignment with its attribute', () => {
    const result = EntityAttributeValueResponseSchema.safeParse(
      asJson({
        id: 'eav1',
        tenantId: 't1',
        entityId: 'e1',
        attributeValueId: 'av1',
        createdAt: new Date('2026-10-01T10:00:00Z'),
        attributeValue: {
          id: 'av1',
          value: '128',
          label: '128 GB',
          meta: null,
          position: 0,
          createdAt: new Date('2026-10-01T10:00:00Z'),
          updatedAt: new Date('2026-10-01T10:00:00Z'),
          tenantId: 't1',
          attributeId: 'a1',
          attribute: { id: 'a1', key: 'storage', name: 'Storage', unit: 'GB' },
        },
      }),
    );
    expect(result.error).toBeUndefined();
  });
});
