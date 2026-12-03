import { PrismaService } from '@app/shared';
import { SyncResourceService } from './sync-resource.service';

const TENANT = '11111111-1111-4111-8111-111111111111';

describe('SyncResourceService.findPage', () => {
  const row = (id: string, resourceType: string, resourceId: string) => ({
    id,
    resourceType,
    resourceId,
    tenantId: TENANT,
  });
  let prisma: {
    syncResource: { findMany: jest.Mock; count: jest.Mock };
    entity: { findMany: jest.Mock };
    node: { findMany: jest.Mock };
    service: { findMany: jest.Mock };
    $transaction: jest.Mock;
  };
  let service: SyncResourceService;

  beforeEach(() => {
    prisma = {
      syncResource: {
        findMany: jest
          .fn()
          .mockResolvedValue([
            row('sr1', 'node', 'n1'),
            row('sr2', 'entity', 'e1'),
            row('sr3', 'image', 'i1'),
            row('sr4', 'node', 'n-deleted'),
          ]),
        count: jest.fn().mockResolvedValue(120),
      },
      entity: {
        findMany: jest.fn().mockResolvedValue([{ id: 'e1', name: 'Apple' }]),
      },
      node: {
        findMany: jest.fn().mockResolvedValue([{ id: 'n1', name: 'Repairs' }]),
      },
      service: { findMany: jest.fn().mockResolvedValue([]) },
      $transaction: jest.fn((queries: Promise<unknown>[]) =>
        Promise.all(queries),
      ),
    };
    service = new SyncResourceService(prisma as unknown as PrismaService);
  });

  it('filters, orders stably and pages in the database', async () => {
    const page = await service.findPage(TENANT, {
      page: 3,
      limit: 50,
      provider: 'shopify',
      targetType: 'collection',
      resourceId: '66666666-6666-4666-8666-666666666666',
      search: 'iPhone 15',
    });

    const expectedWhere = {
      tenantId: TENANT,
      provider: 'shopify',
      targetType: 'collection',
      resourceId: '66666666-6666-4666-8666-666666666666',
      OR: [
        { externalHandle: { contains: 'iPhone 15', mode: 'insensitive' } },
        { externalHandle: { contains: 'iphone-15' } },
        { externalId: { contains: 'iPhone 15', mode: 'insensitive' } },
      ],
    };
    expect(prisma.syncResource.findMany).toHaveBeenCalledWith({
      where: expectedWhere,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      skip: 100,
      take: 50,
    });
    expect(prisma.syncResource.count).toHaveBeenCalledWith({
      where: expectedWhere,
    });
    expect(page.meta).toEqual({
      total: 120,
      page: 3,
      limit: 50,
      totalPages: 3,
    });
  });

  it('adds names from tenant-scoped lookups, null when not found', async () => {
    const page = await service.findPage(TENANT, { page: 1, limit: 50 });

    expect(page.data.map((r) => r.resourceName)).toEqual([
      'Repairs',
      'Apple',
      null,
      null,
    ]);
    expect(prisma.node.findMany).toHaveBeenCalledWith({
      where: { id: { in: ['n1', 'n-deleted'] }, tenantId: TENANT },
      select: { id: true, name: true },
    });
    expect(prisma.entity.findMany).toHaveBeenCalledWith({
      where: { id: { in: ['e1'] }, tenantId: TENANT },
      select: { id: true, name: true },
    });
  });
});
