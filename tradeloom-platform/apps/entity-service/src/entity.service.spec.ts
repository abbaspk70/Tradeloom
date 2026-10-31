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

describe('EntityService.delete', () => {
  // Apple > iPhone > iPhone 6s: two descendants
  const children: Record<string, string[]> = {
    apple: ['iphone'],
    iphone: ['iphone-6s'],
  };
  const setup = () => {
    const prisma = {
      entity: {
        findFirst: jest
          .fn()
          .mockResolvedValue({ id: 'apple', tenantId: TENANT }),
        findMany: jest.fn(
          ({ where }: { where: { parentId: { in: string[] } } }) =>
            Promise.resolve(
              where.parentId.in.flatMap((id) =>
                (children[id] ?? []).map((child) => ({ id: child })),
              ),
            ),
        ),
        delete: jest.fn().mockResolvedValue({}),
      },
      service: { count: jest.fn().mockResolvedValue(11) },
      node: { count: jest.fn().mockResolvedValue(5) },
    };
    const eventBus = { publishEntityEvent: jest.fn() };
    const service = new EntityService(
      prisma as unknown as PrismaService,
      {} as ClientProxy,
      eventBus as unknown as EventBusService,
    );
    return { prisma, eventBus, service };
  };

  it('reports what the cascade would remove and unlink, across the subtree', async () => {
    const { prisma, service } = setup();
    await expect(service.deleteImpact(TENANT, 'apple')).resolves.toEqual({
      entities: 2,
      nodes: 0,
      services: 11,
      unlinkedNodes: 5,
    });
    expect(prisma.service.count).toHaveBeenCalledWith({
      where: {
        tenantId: TENANT,
        entityId: { in: ['apple', 'iphone', 'iphone-6s'] },
      },
    });
  });

  it('refuses a cascading delete until confirmed', async () => {
    const { prisma, eventBus, service } = setup();
    await expect(service.delete(TENANT, 'apple', false)).rejects.toThrow(
      'Also deletes 2 child entities and 11 services, and unlinks 5 nodes. Delete with cascade=true to confirm.',
    );
    expect(prisma.entity.delete).not.toHaveBeenCalled();
    expect(eventBus.publishEntityEvent).not.toHaveBeenCalled();

    await expect(service.delete(TENANT, 'apple', true)).resolves.toEqual({
      success: true,
    });
    expect(prisma.entity.delete).toHaveBeenCalledWith({
      where: { id: 'apple' },
    });
  });

  it('deletes an entity that takes nothing with it without confirmation', async () => {
    const { prisma, service } = setup();
    prisma.entity.findFirst.mockResolvedValue({
      id: 'iphone-6s',
      tenantId: TENANT,
    });
    prisma.service.count.mockResolvedValue(0);
    prisma.node.count.mockResolvedValue(0);
    await expect(service.delete(TENANT, 'iphone-6s', false)).resolves.toEqual({
      success: true,
    });
  });
});
