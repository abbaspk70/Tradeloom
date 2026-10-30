import { PrismaService } from '@app/shared';
import { SyncJobService } from './sync-job.service';

const TENANT = '11111111-1111-4111-8111-111111111111';

describe('SyncJobService.findPage', () => {
  it('filters in the query, orders stably and returns page meta', async () => {
    const prisma = {
      syncJob: {
        findMany: jest.fn().mockResolvedValue([{ id: 'j1' }]),
        count: jest.fn().mockResolvedValue(1),
      },
      $transaction: jest.fn((queries: Promise<unknown>[]) =>
        Promise.all(queries),
      ),
    };
    const service = new SyncJobService(prisma as unknown as PrismaService);

    const page = await service.findPage(TENANT, {
      page: 1,
      limit: 20,
      provider: 'shopify',
      status: 'failed',
    });

    const where = { tenantId: TENANT, provider: 'shopify', status: 'failed' };
    expect(prisma.syncJob.findMany).toHaveBeenCalledWith({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      skip: 0,
      take: 20,
    });
    expect(prisma.syncJob.count).toHaveBeenCalledWith({ where });
    expect(page).toEqual({
      data: [{ id: 'j1' }],
      meta: { total: 1, page: 1, limit: 20, totalPages: 1 },
    });
  });
});
