import { PrismaService } from '@app/shared';
import { IntegrationLogService } from './integration-log.service';

const TENANT = '11111111-1111-4111-8111-111111111111';

describe('IntegrationLogService.findPage', () => {
  it('filters in the query, orders stably and returns page meta', async () => {
    const prisma = {
      integrationLog: {
        findMany: jest.fn().mockResolvedValue([{ id: 'l1' }]),
        count: jest.fn().mockResolvedValue(101),
      },
      $transaction: jest.fn((queries: Promise<unknown>[]) =>
        Promise.all(queries),
      ),
    };
    const service = new IntegrationLogService(
      prisma as unknown as PrismaService,
    );

    const page = await service.findPage(TENANT, {
      page: 3,
      limit: 50,
      level: 'error',
    });

    const where = { tenantId: TENANT, level: 'error' };
    expect(prisma.integrationLog.findMany).toHaveBeenCalledWith({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      skip: 100,
      take: 50,
    });
    expect(prisma.integrationLog.count).toHaveBeenCalledWith({ where });
    expect(page.meta).toEqual({
      total: 101,
      page: 3,
      limit: 50,
      totalPages: 3,
    });
  });
});
