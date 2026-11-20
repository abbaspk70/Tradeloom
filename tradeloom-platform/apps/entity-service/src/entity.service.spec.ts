import { ClientProxy } from '@nestjs/microservices';
import { EventBusService, PrismaService } from '@app/shared';
import { EntityService } from './entity.service';
import type { EntityEvents } from './entity-events';
import type { ConfigService } from '@nestjs/config';
import type { UpdateEntityDto } from '@app/shared';

// Our Cloudinary account, as the services read it from config
const CLOUD_CONFIG = {
  get: () => 'tradeloom',
} as unknown as ConfigService;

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
      {} as EntityEvents,
      CLOUD_CONFIG,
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
  const entityRow = (id: string, parentId: string | null) => ({
    id,
    tenantId: TENANT,
    parentId,
    entityTypeId: null,
    name: id,
    slug: id,
    image: null,
    position: 0,
    attributeValues: [],
  });
  const rows: Record<string, ReturnType<typeof entityRow>> = {
    apple: entityRow('apple', null),
    iphone: entityRow('iphone', 'apple'),
    'iphone-6s': entityRow('iphone-6s', 'iphone'),
  };
  const repair = {
    id: 's1',
    entityId: 'iphone-6s',
    entityVariantId: null,
    serviceTemplateId: 't1',
    variantKey: null,
    name: 'Skärmbyte',
    slug: 'skarmbyte',
    sku: 'SKU',
    price: { toString: () => '699' },
    image: null,
    isActive: true,
  };
  type Where = { parentId?: { in: string[] }; id?: { in: string[] } };
  const setup = (services = [repair], nodes = [{ id: 'laga-iphone-6s' }]) => {
    const prisma = {
      entity: {
        findFirst: jest.fn().mockResolvedValue(rows.apple),
        // Children of some parents (descendant walk), or rows by id
        findMany: jest.fn(({ where }: { where: Where }) =>
          Promise.resolve(
            where.parentId
              ? where.parentId.in.flatMap((id) =>
                  (children[id] ?? []).map((child) => ({ id: child })),
                )
              : (where.id?.in ?? []).map((id) => rows[id]),
          ),
        ),
        delete: jest.fn().mockResolvedValue({}),
      },
      service: {
        count: jest.fn().mockResolvedValue(services.length),
        findMany: jest.fn().mockResolvedValue(services),
      },
      node: {
        count: jest.fn().mockResolvedValue(nodes.length),
        findMany: jest.fn().mockResolvedValue(nodes),
      },
    };
    const eventBus = {
      publishEntityEvent: jest.fn(),
      announceCascade: jest.fn(),
    };
    const service = new EntityService(
      prisma as unknown as PrismaService,
      {} as ClientProxy,
      eventBus as unknown as EventBusService,
      {} as EntityEvents,
      CLOUD_CONFIG,
    );
    return { prisma, eventBus, service };
  };

  it('reports what the cascade would remove and unlink, across the subtree', async () => {
    const { prisma, service } = setup();
    await expect(service.deleteImpact(TENANT, 'apple')).resolves.toEqual({
      entities: 2,
      nodes: 0,
      services: 1,
      unlinkedNodes: 1,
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
      'Also deletes 2 child entities and 1 service, and unlinks 1 node. Delete with cascade=true to confirm.',
    );
    expect(prisma.entity.delete).not.toHaveBeenCalled();
    expect(eventBus.publishEntityEvent).not.toHaveBeenCalled();
    expect(eventBus.announceCascade).not.toHaveBeenCalled();
  });

  it('announces what the cascade removed and unlinked, as it was', async () => {
    const { prisma, eventBus, service } = setup();
    await expect(service.delete(TENANT, 'apple', true)).resolves.toEqual({
      success: true,
    });
    expect(prisma.entity.delete).toHaveBeenCalledWith({
      where: { id: 'apple' },
    });
    expect(eventBus.publishEntityEvent).toHaveBeenCalledWith(
      expect.objectContaining({ resourceId: 'apple', action: 'deleted' }),
    );
    const [, cause, effects] = eventBus.announceCascade.mock.calls[0] as [
      string,
      string,
      {
        entities: { id: string; previous: { parentId: string | null } }[];
        services: {
          id: string;
          previous: { entityId: string; price: number | null };
        }[];
        changedNodeIds: string[];
      },
    ];
    expect(cause).toBe('entity:apple');
    expect(
      effects.entities.map(({ id, previous }) => [id, previous.parentId]),
    ).toEqual([
      ['iphone', 'apple'],
      ['iphone-6s', 'iphone'],
    ]);
    // Prices travel as numbers
    expect(effects.services).toEqual([
      {
        id: 's1',
        previous: expect.objectContaining({
          entityId: 'iphone-6s',
          price: 699,
        }) as unknown,
      },
    ]);
    expect(effects.changedNodeIds).toEqual(['laga-iphone-6s']);
  });

  it('deletes an entity that takes nothing with it without confirmation', async () => {
    const { prisma, service } = setup([], []);
    prisma.entity.findFirst.mockResolvedValue(rows['iphone-6s']);
    await expect(service.delete(TENANT, 'iphone-6s', false)).resolves.toEqual({
      success: true,
    });
  });
});

describe('EntityService image alt text', () => {
  // An update request with only the given fields (the others not sent)
  const changes = (fields: Partial<UpdateEntityDto>) =>
    fields as UpdateEntityDto;
  const setup = () => {
    const prisma = {
      entity: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'e1',
          parentId: null,
          entityTypeId: null,
          name: 'iPhone 15',
          slug: 'iphone-15',
          image: null,
          imageAltText: 'Old text',
          position: 0,
          attributeValues: [],
        }),
        findUnique: jest.fn().mockResolvedValue(null),
        update: jest.fn((args: { data: unknown }) =>
          Promise.resolve({ id: 'e1', ...(args.data as object) }),
        ),
      },
    };
    const events = { publish: jest.fn() };
    const service = new EntityService(
      prisma as unknown as PrismaService,
      {} as ClientProxy,
      {} as EventBusService,
      events as unknown as EntityEvents,
      CLOUD_CONFIG,
    );
    const dataOf = () =>
      (prisma.entity.update.mock.calls[0][0] as { data: object }).data;
    return { service, dataOf };
  };

  it('stores the alt text trimmed, and clears it for null or blank', async () => {
    let { service, dataOf } = setup();
    await service.update(
      TENANT,
      'e1',
      changes({ imageAltText: ' iPhone 15 i svart ' }),
    );
    expect(dataOf()).toEqual({ imageAltText: 'iPhone 15 i svart' });

    ({ service, dataOf } = setup());
    await service.update(TENANT, 'e1', changes({ imageAltText: '  ' }));
    expect(dataOf()).toEqual({ imageAltText: null });

    ({ service, dataOf } = setup());
    await service.update(TENANT, 'e1', changes({ imageAltText: null }));
    expect(dataOf()).toEqual({ imageAltText: null });
  });

  it('keeps the alt text when it is not sent', async () => {
    const { service, dataOf } = setup();
    await service.update(TENANT, 'e1', changes({ name: 'iPhone 15 Pro' }));
    expect(dataOf()).toEqual({ name: 'iPhone 15 Pro' });
  });
});
