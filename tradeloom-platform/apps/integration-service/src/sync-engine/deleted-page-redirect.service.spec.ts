import type { PrismaService, SyncEvent } from '@app/shared';
import { DeletedPageRedirectService } from './deleted-page-redirect.service';

// The service imports ShopifyApiService, whose adapters pull in jsdom (ESM-only deps)
jest.mock('../providers/shopify/html-to-richtext.util', () => ({
  htmlToShopifyRichText: jest.fn(),
}));

const TENANT = '11111111-1111-4111-8111-111111111111';
const credentials = { shop_domain: 'x.myshopify.com', access_token: 't' };
const deletedRepair = (previous: unknown = { entityId: 'device-1' }) =>
  ({
    tenantId: TENANT,
    resourceType: 'service',
    resourceId: 'repair-1',
    action: 'deleted',
    timestamp: new Date(),
    data: null,
    previous,
  }) as unknown as SyncEvent;
const repairPage = {
  targetSubtype: 'repairs',
  externalHandle: 'iphone-15-skarmbyte-original',
};

function setup({
  devicePage = 'laga-iphone-15',
  shopifyFails = false,
}: { devicePage?: string | null; shopifyFails?: boolean } = {}) {
  const prisma = {
    mappingSet: {
      findMany: jest.fn().mockResolvedValue([
        {
          targetType: 'metaobject',
          targetSubtype: 'category',
          nodeTypeFilter: ['service'],
        },
      ]),
    },
    node: { findMany: jest.fn().mockResolvedValue([{ id: 'node-1' }]) },
    syncResource: {
      findFirst: jest
        .fn()
        .mockResolvedValue(devicePage ? { externalHandle: devicePage } : null),
    },
  };
  const shopifyApi = {
    getMetaobjectPagePrefix: jest.fn((_c: unknown, type: string) =>
      Promise.resolve(
        (
          { repairs: 'repairs', category: 'categories' } as Record<
            string,
            string
          >
        )[type] ?? null,
      ),
    ),
    saveUrlRedirect: jest.fn(() =>
      shopifyFails
        ? Promise.reject(new Error('Shopify API error: 503'))
        : Promise.resolve(),
    ),
  };
  const logs = { create: jest.fn().mockResolvedValue({}) };
  const service = new DeletedPageRedirectService(
    prisma as unknown as PrismaService,
    shopifyApi as never,
    logs as never,
  );
  const logged = () =>
    (
      logs.create.mock.calls as [string, { level: string; message: string }][]
    ).map(([, l]) => `${l.level}: ${l.message}`);
  return { service, prisma, shopifyApi, logged };
}

describe('DeletedPageRedirectService', () => {
  it('redirects a deleted repair’s page to its device’s repair page', async () => {
    const { service, prisma, shopifyApi, logged } = setup();
    await service.redirectDeletedRepair(
      deletedRepair(),
      credentials,
      repairPage,
    );
    expect(shopifyApi.saveUrlRedirect).toHaveBeenCalledWith(
      credentials,
      '/pages/repairs/iphone-15-skarmbyte-original',
      '/pages/categories/laga-iphone-15',
    );
    // The device's nodes of the types whose data lists repairs, tenant-scoped
    expect(prisma.node.findMany).toHaveBeenCalledWith({
      where: {
        tenantId: TENANT,
        entityId: 'device-1',
        nodeType: { key: { in: ['service'] } },
      },
      select: { id: true },
    });
    expect(logged()).toEqual([
      'info: Redirected /pages/repairs/iphone-15-skarmbyte-original to /pages/categories/laga-iphone-15',
    ]);
  });

  it('leaves the URL when the device has no page', async () => {
    const { service, shopifyApi, logged } = setup({ devicePage: null });
    await service.redirectDeletedRepair(
      deletedRepair(),
      credentials,
      repairPage,
    );
    expect(shopifyApi.saveUrlRedirect).not.toHaveBeenCalled();
    expect(logged()).toEqual([
      'info: /pages/repairs/iphone-15-skarmbyte-original not redirected: its device has no page',
    ]);
  });

  it('logs a failed redirect instead of failing the delete', async () => {
    const { service, logged } = setup({ shopifyFails: true });
    await expect(
      service.redirectDeletedRepair(deletedRepair(), credentials, repairPage),
    ).resolves.toBeUndefined();
    expect(logged()).toEqual([
      "warning: The deleted page's URL was not redirected: Shopify API error: 503",
    ]);
  });

  it('does nothing for other resources, pages without a URL or deletes without a snapshot', async () => {
    const { service, shopifyApi } = setup();
    await service.redirectDeletedRepair(
      { ...deletedRepair(), resourceType: 'node' } as SyncEvent,
      credentials,
      repairPage,
    );
    await service.redirectDeletedRepair(
      deletedRepair(null),
      credentials,
      repairPage,
    );
    await service.redirectDeletedRepair(deletedRepair(), credentials, {
      targetSubtype: 'no-pages',
      externalHandle: 'x',
    });
    expect(shopifyApi.saveUrlRedirect).not.toHaveBeenCalled();
  });
});
