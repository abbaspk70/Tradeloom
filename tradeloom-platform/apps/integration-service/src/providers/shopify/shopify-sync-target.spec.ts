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
