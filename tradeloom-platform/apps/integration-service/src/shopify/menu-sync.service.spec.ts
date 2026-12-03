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
      { credentials: () => Promise.resolve({}) } as never,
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

  it('previews the same items against the store’s menu, writing nothing', async () => {
    const { shopify, service } = setup();
    shopify.findMenuByHandle.mockResolvedValue({
      id: 'gid://shopify/Menu/9',
      title: 'Main menu',
      handle: 'main-menu',
      items: [
        {
          id: 'm1',
          title: 'Phones',
          type: 'METAOBJECT',
          resourceId: 'gid://shopify/Metaobject/1',
          url: null,
          items: [],
        },
        {
          id: 'm2',
          title: 'Blog',
          type: 'HTTP',
          resourceId: null,
          url: 'https://shop/blogs/news',
          items: [],
        },
      ],
    });

    const preview = await service.previewMenu(TENANT, 'main-menu');

    expect(shopify.updateMenu).not.toHaveBeenCalled();
    expect(shopify.createMenu).not.toHaveBeenCalled();
    expect(preview).toMatchObject({
      menuExists: true,
      currentCount: 2,
      newCount: 3,
      added: [
        ['phones', 'iphone-skal'],
        ['phones', 'laga-iphone'],
      ],
      removed: [['Blog']],
      renamed: [{ path: ['Phones'], title: 'phones' }],
      moved: [],
      reordered: [],
      skipped: [{ nodeId: 'unsynced', name: 'unsynced' }],
      tooDeep: [],
    });
    expect(preview.items[0]).toMatchObject({
      title: 'phones',
      resourceId: 'gid://shopify/Metaobject/1',
      url: null,
    });
  });

  it('lists pages deeper than three levels as left out', async () => {
    const { prisma, service } = setup();
    prisma.node.findMany.mockResolvedValue([
      node('l1', null, 0),
      node('l2', 'l1', 0),
      node('l3', 'l2', 0),
      node('l4', 'l3', 0),
    ]);
    prisma.syncResource.findMany.mockResolvedValue(
      ['l1', 'l2', 'l3', 'l4'].map((id) => ({
        resourceId: id,
        targetType: 'metaobject',
        externalId: `gid://shopify/Metaobject/${id}`,
      })),
    );
    const preview = await service.previewMenu(TENANT, 'main-menu');
    expect(preview.newCount).toBe(3);
    expect(preview.tooDeep).toEqual([{ nodeId: 'l4', name: 'l4' }]);
  });

  it('a menu the store does not have yet: everything is added', async () => {
    const { shopify, service } = setup();
    shopify.findMenuByHandle.mockResolvedValue(null);
    const preview = await service.previewMenu(TENANT, 'new-menu');
    expect(preview).toMatchObject({ menuExists: false, currentCount: 0 });
    expect(preview.added).toHaveLength(3);
  });
});
