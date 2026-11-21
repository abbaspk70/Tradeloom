import { ShopifySyncTarget } from './shopify-sync-target';
import type { ShopifyCredentials } from './shopify-api.service';

const credentials: ShopifyCredentials = {
  shop_domain: 'test-store.myshopify.com',
  access_token: 'shpat_test',
};

describe('ShopifySyncTarget metaobject status', () => {
  const save = async (
    publishable: boolean,
    sourceData: Record<string, unknown>,
    templateSuffix: string | null = null,
  ) => {
    const saveMetaobject = jest
      .fn<Promise<unknown>, unknown[]>()
      .mockResolvedValue({ id: 'gid', handle: 'h' });
    const target = new ShopifySyncTarget(
      {
        getMetaobjectCapabilities: () =>
          Promise.resolve({ pagePrefix: 'repairs', publishable }),
        saveMetaobject,
      } as never,
      {} as never,
    );
    await target.syncToShopify(
      credentials,
      'metaobject',
      'repairs',
      { fields: { name: 'X' } },
      null,
      { slug: 'h', ...sourceData },
      templateSuffix,
    );
    return saveMetaobject.mock.calls[0][4];
  };

  it('sends no status to a type without statuses (Shopify would refuse the save)', async () => {
    expect(await save(false, { isOffered: false })).toBeUndefined();
    expect(await save(false, {}, 'alt')).toEqual({
      onlineStore: { templateSuffix: 'alt' },
    });
  });

  it('sends ACTIVE for an offered repair and DRAFT for one no longer offered', async () => {
    expect(await save(true, { isActive: true, isOffered: true })).toEqual({
      publishable: { status: 'ACTIVE' },
    });
    expect(await save(true, { isActive: true, isOffered: false })).toEqual({
      publishable: { status: 'DRAFT' },
    });
    expect(await save(true, { isActive: false }, 'alt')).toEqual({
      onlineStore: { templateSuffix: 'alt' },
      publishable: { status: 'DRAFT' },
    });
  });
});

describe('ShopifySyncTarget collection image', () => {
  const save = async (
    transformedData: Record<string, unknown>,
    fieldMappings: {
      externalField: string;
      enabled?: boolean;
      transformer?: string;
    }[],
  ) => {
    const saveCollection = jest
      .fn<Promise<unknown>, unknown[]>()
      .mockResolvedValue({ id: 'gid', handle: 'h' });
    const target = new ShopifySyncTarget(
      { saveCollection } as never,
      {
        getResolvedRules: () =>
          Promise.resolve({
            appliedDisjunctively: false,
            rules: [{ column: 'TAG', relation: 'EQUALS', condition: 'x' }],
          }),
      } as never,
    );
    await target.syncToShopify(
      credentials,
      'collection',
      null,
      { title: 'iPhone 15', ...transformedData },
      'gid://shopify/Collection/1',
      { slug: 'iphone-15' },
      null,
      'shopify',
      {
        tenantId: 't1',
        syncResourceId: 'sr1',
        resourceType: 'node',
        resourceTypeKey: 'product',
      },
      fieldMappings.map((m) => ({ transformer: 'string', ...m })),
    );
    const input = saveCollection.mock.calls[0][2] as Record<string, unknown>;
    return input;
  };

  it('sends the image with its alt text, the title without one', async () => {
    expect(
      (await save({ image: 'https://cdn/a.png' }, [{ externalField: 'image' }]))
        .image,
    ).toEqual({ src: 'https://cdn/a.png', altText: 'iPhone 15' });
  });

  it('removes the image when the mapped image is empty', async () => {
    const input = await save({ image: '' }, [{ externalField: 'image' }]);
    expect(input).toHaveProperty('image', null);
  });

  it('sends a money value as a money metafield, not JSON', async () => {
    const input = await save(
      {
        metafields: {
          custom: { price: { amount: '649.00', currency_code: 'SEK' } },
        },
      },
      [{ externalField: 'metafields.custom.price', transformer: 'money' }],
    );
    expect(input.metafields).toEqual([
      {
        namespace: 'custom',
        key: 'price',
        type: 'money',
        value: '{"amount":"649.00","currency_code":"SEK"}',
      },
    ]);
  });

  it('leaves the image alone without an enabled image mapping', async () => {
    expect(await save({}, [])).not.toHaveProperty('image');
    expect(
      await save({}, [{ externalField: 'image', enabled: false }]),
    ).not.toHaveProperty('image');
  });
});
