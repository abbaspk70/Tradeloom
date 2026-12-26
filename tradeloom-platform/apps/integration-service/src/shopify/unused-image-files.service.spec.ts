import { NotFoundException } from '@nestjs/common';
import type { PrismaService } from '@app/shared';
import { UnusedImageFilesService } from './unused-image-files.service';
import { ActiveShopifyConnection } from './active-shopify-connection';
import type { ShopifyApiService } from '../providers/shopify/shopify-api.service';
import type { ConnectionCredentialsService } from '../providers/connection-credentials.service';

const TENANT = 't1';
const upload = (id: string, url: string) => ({
  id,
  externalId: `gid://shopify/MediaImage/${id}`,
  externalHandle: url,
  createdAt: new Date(0),
});

const setup = ({ connection = true } = {}) => {
  const uploads = [
    upload('1', 'https://cdn/iphone-old.jpg'),
    upload('2', 'https://cdn/iphone.jpg'),
    upload('3', 'https://cdn/icon.png'),
    upload('4', 'https://cdn/deleted-page.jpg'),
  ];
  const prisma = {
    externalConnection: {
      findFirst: jest.fn().mockResolvedValue(connection ? { id: 'c1' } : null),
    },
    syncResource: {
      findMany: jest.fn(({ where }: { where: { id?: { in: string[] } } }) =>
        Promise.resolve(
          where.id
            ? uploads.filter((u) => where.id?.in.includes(u.id))
            : uploads,
        ),
      ),
      count: jest.fn().mockResolvedValue(2),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    entity: {
      findMany: jest
        .fn()
        .mockResolvedValue([{ image: 'https://cdn/iphone.jpg' }]),
    },
    node: { findMany: jest.fn().mockResolvedValue([]) },
    nodeGroup: { findMany: jest.fn().mockResolvedValue([]) },
    serviceTemplate: {
      findMany: jest
        .fn()
        .mockResolvedValue([
          { iconUrl: 'https://cdn/icon.png' },
          { iconUrl: null },
        ]),
    },
    chatSettings: { findUnique: jest.fn().mockResolvedValue(null) },
  };
  const deleteFiles = jest.fn((_credentials: unknown, ids: string[]) =>
    Promise.resolve(
      ids[0].endsWith('/4')
        ? { deleted: [], errors: ['File is in use'] }
        : { deleted: ids, errors: [] },
    ),
  );
  const service = new UnusedImageFilesService(
    prisma as unknown as PrismaService,
    { deleteFiles } as unknown as ShopifyApiService,
    new ActiveShopifyConnection(
      prisma as unknown as PrismaService,
      { forStore: () => ({}) } as unknown as ConnectionCredentialsService,
    ),
  );
  return { service, prisma, deleteFiles };
};

describe('UnusedImageFilesService', () => {
  it('reports the uploaded files no record uses, with what may still show old ones', async () => {
    const { service } = setup();
    const report = await service.report(TENANT, 'c1');
    expect(report.files.map((f) => [f.id, f.url])).toEqual([
      ['1', 'https://cdn/iphone-old.jpg'],
      ['4', 'https://cdn/deleted-page.jpg'],
    ]);
    expect(report.inUse).toBe(2);
    expect(report.notSyncedRecords).toBe(2);
  });

  it('deletes only chosen files still unused, and forgets those Shopify deleted', async () => {
    const { service, prisma, deleteFiles } = setup();
    const result = await service.delete(TENANT, 'c1', ['1', '2', '4']);
    // 2 is in use again: never sent to Shopify
    expect(deleteFiles.mock.calls.map((call) => call[1])).toEqual([
      ['gid://shopify/MediaImage/1'],
      ['gid://shopify/MediaImage/4'],
    ]);
    expect(prisma.syncResource.deleteMany).toHaveBeenCalledTimes(1);
    expect(prisma.syncResource.deleteMany).toHaveBeenCalledWith({
      where: { id: '1', tenantId: TENANT },
    });
    expect(result).toEqual({
      deleted: 1,
      skipped: 1,
      failed: [
        {
          id: '4',
          url: 'https://cdn/deleted-page.jpg',
          error: 'File is in use',
        },
      ],
    });
  });

  it("refuses another tenant's or a missing connection", async () => {
    const { service, deleteFiles } = setup({ connection: false });
    await expect(service.report(TENANT, 'c2')).rejects.toThrow(
      NotFoundException,
    );
    await expect(service.delete(TENANT, 'c2', ['1'])).rejects.toThrow(
      NotFoundException,
    );
    expect(deleteFiles).not.toHaveBeenCalled();
  });
});
