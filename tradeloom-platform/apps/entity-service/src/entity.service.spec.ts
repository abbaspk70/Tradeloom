import { ClientProxy } from '@nestjs/microservices';
import { EventBusService, PrismaService } from '@app/shared';
import { EntityService } from './entity.service';

const TENANT = '11111111-1111-4111-8111-111111111111';

describe('EntityService.findPage', () => {
  const setup = () => {
    const prisma = {
      entity: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'e1',
            name: 'Apple',
            entityVariants: [{ entityVariant: { id: 'v1', name: 'Pro' } }],
          },
        ]),
        count: jest.fn().mockResolvedValue(1),
      },
      $transaction: jest.fn((queries: Promise<unknown>[]) =>
        Promise.all(queries),
      ),
    };
    const service = new EntityService(
      prisma as unknown as PrismaService,
      {} as ClientProxy,
      {} as EventBusService,
    );
    return { prisma, service };
  };

  it('searches, resolves ids and sorts by name for pickers', async () => {
    const { prisma, service } = setup();
    const page = await service.findPage(TENANT, {
      page: 1,
      limit: 20,
      search: 'app',
      ids: ['e1', 'e2'],
      sort: 'name',
    });

    expect(prisma.entity.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tenantId: TENANT,
          id: { in: ['e1', 'e2'] },
          OR: [
            { name: { contains: 'app', mode: 'insensitive' } },
            { slug: { contains: 'app', mode: 'insensitive' } },
          ],
        },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        skip: 0,
        take: 20,
      }),
    );
    // Variant links are flattened like the old list endpoint
    expect(page.data[0]).toEqual({
      id: 'e1',
      name: 'Apple',
      variants: [{ id: 'v1', name: 'Pro' }],
    });
  });

  it('counts roots and sorts by recency for the dashboard', async () => {
    const { prisma, service } = setup();
    await service.findPage(TENANT, {
      page: 1,
      limit: 1,
      roots: true,
      sort: 'recent',
    });
    expect(prisma.entity.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId: TENANT, parentId: null },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      }),
    );
    expect(prisma.entity.count).toHaveBeenCalledWith({
      where: { tenantId: TENANT, parentId: null },
    });
  });
});
