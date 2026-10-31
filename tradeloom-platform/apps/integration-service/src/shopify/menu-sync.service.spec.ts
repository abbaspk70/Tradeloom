import { MenuSyncService } from './menu-sync.service';

// The service imports ShopifyApiService for DI, which pulls in jsdom (ESM-only deps)
jest.mock('../providers/shopify/html-to-richtext.util', () => ({
  htmlToShopifyRichText: jest.fn(),
}));

const TENANT = 't1';

const node = (id: string, parentId: string | null, position: number) => ({
  id,
  name: id,
  slug: id,
  title: null,
  shortDescription: null,
  seoTitle: null,
  imageAltText: null,
  position,
  isActive: true,
  isMenuItem: true,
  parentId,
  entity: null,
  nodeType: null,
  nodeGroup: null,
  parent: null,
});

describe('MenuSyncService.syncMenu', () => {
  const setup = () => {
    const prisma = {
      externalConnection: {
        findFirst: jest.fn().mockResolvedValue({ id: 'c1', credentials: {} }),
      },
      node: {
        findMany: jest
          .fn()
          .mockResolvedValue([
            node('phones', null, 2),
            node('iphone-skal', 'phones', 1),
            node('laga-iphone', 'phones', 0),
            node('unsynced', null, 0),
          ]),
      },
      syncResource: {
        findMany: jest.fn().mockResolvedValue([
          {
            resourceId: 'phones',
            targetType: 'metaobject',
            externalId: 'gid://shopify/Metaobject/1',
          },
          // A product node: collection first or last, the collection wins
          {
            resourceId: 'iphone-skal',
            targetType: 'collection',
            externalId: 'gid://shopify/Collection/2',
          },
          {
            resourceId: 'iphone-skal',
            targetType: 'metaobject',
            externalId: 'gid://shopify/Metaobject/2',
          },
          {
            resourceId: 'laga-iphone',
            targetType: 'metaobject',
            externalId: 'gid://shopify/Metaobject/3',
          },
        ]),
      },
    };
    const shopify = {
      findMenuByHandle: jest
        .fn()
        .mockResolvedValue({ id: 'gid://shopify/Menu/9' }),
      updateMenu: jest.fn().mockResolvedValue({ id: 'gid://shopify/Menu/9' }),
      createMenu: jest.fn(),
    };
    const syncResources = { upsert: jest.fn() };
    const service = new MenuSyncService(
      { read: () => ({}) } as never,
      prisma as never,
      shopify as never,
      syncResources as never,
    );
    return { prisma, shopify, service };
  };

  it('links nodes with a collection to it and the others to their metaobject page', async () => {
    const { prisma, shopify, service } = setup();
    const result = await service.syncMenu(TENANT, 'main-menu', 'Main menu');

    expect(shopify.updateMenu).toHaveBeenCalledWith(
      {},
      'gid://shopify/Menu/9',
      'Main menu',
      [
        {
          title: 'phones',
          type: 'METAOBJECT',
          resourceId: 'gid://shopify/Metaobject/1',
          items: [
            {
              title: 'iphone-skal',
              type: 'COLLECTION',
              resourceId: 'gid://shopify/Collection/2',
            },
            {
              title: 'laga-iphone',
              type: 'METAOBJECT',
              resourceId: 'gid://shopify/Metaobject/3',
            },
          ],
        },
      ],
    );
    expect(result).toMatchObject({ itemCount: 3, skippedCount: 1 });

    // One tenant-scoped lookup, ignoring records whose Shopify object is gone or going
    expect(prisma.syncResource.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.syncResource.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: TENANT,
          resourceType: 'node',
          syncStatus: { notIn: ['deleted', 'unsyncing', 'delete_failed'] },
        }) as unknown,
      }),
    );
  });
});
