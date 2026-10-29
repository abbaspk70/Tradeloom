import {
  FieldDefinitionSchema,
  JobInfoSchema,
  ShopifyMenuSchema,
} from './integration-operations.responses';

describe('integration operation responses', () => {
  it('checks menu items at every depth', () => {
    const item = (id: string, items: unknown[] = []) => ({
      id,
      title: id,
      type: 'METAOBJECT',
      resourceId: null,
      url: null,
      items,
    });
    const menu = {
      id: 'gid://shopify/Menu/1',
      title: 'Main',
      handle: 'main',
      items: [item('a', [item('b', [item('c')])])],
    };
    expect(ShopifyMenuSchema.safeParse(menu).error).toBeUndefined();

    const broken = { ...menu, items: [item('a', [{ id: 'b', title: 'b' }])] };
    expect(ShopifyMenuSchema.safeParse(broken).success).toBe(false);
  });

  it('rejects a field type the mapping UI cannot render', () => {
    expect(
      FieldDefinitionSchema.safeParse({ key: 'k', label: 'K', type: 'string' })
        .success,
    ).toBe(true);
    expect(
      FieldDefinitionSchema.safeParse({ key: 'k', label: 'K', type: 'list' })
        .success,
    ).toBe(false);
  });

  it('accepts a job without optional timestamps', () => {
    expect(
      JobInfoSchema.safeParse({
        id: '1',
        name: 'sync',
        data: { tenantId: 't1' },
        progress: 0,
        attemptsMade: 0,
        timestamp: 1_700_000_000_000,
      }).error,
    ).toBeUndefined();
  });
});
