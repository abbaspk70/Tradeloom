import type { Prisma } from '@prisma/client';
import { offeredServiceWhere } from '@app/shared';
import type { PrismaService } from '@app/shared';
import {
  ServiceCoverageService,
  descendantsOf,
  rootOf,
} from './service-coverage.service';

const TENANT = '11111111-1111-4111-8111-111111111111';

// apple > iphone-series > iphone-16; samsung > galaxy-s24; a two-entity cycle
const entry = (name: string, parentId: string | null, entityType: string) => ({
  name,
  parentId,
  entityType,
});
const tree = new Map([
  ['apple', entry('Apple', null, 'Brand')],
  ['iphone-series', entry('iPhone', 'apple', 'Series')],
  ['iphone-16', entry('iPhone 16', 'iphone-series', 'Device')],
  ['samsung', entry('Samsung', null, 'Brand')],
  ['galaxy-s24', entry('Galaxy S24', 'samsung', 'Device')],
  ['loop-a', entry('A', 'loop-b', 'Device')],
  ['loop-b', entry('B', 'loop-a', 'Device')],
]);

describe('tree helpers', () => {
  it('finds the top-level record', () => {
    expect(rootOf('iphone-16', tree)).toBe('apple');
    expect(rootOf('galaxy-s24', tree)).toBe('samsung');
    expect(rootOf('apple', tree)).toBeNull();
    expect(rootOf('loop-a', tree)).toBe('loop-b');
  });

  it('lists every record below a root', () => {
    expect(descendantsOf('apple', tree).sort()).toEqual([
      'iphone-16',
      'iphone-series',
    ]);
    expect(descendantsOf('unknown', tree)).toEqual([]);
    expect(descendantsOf('loop-a', tree)).toEqual(['loop-b']);
  });
});

describe('ServiceCoverageService', () => {
  // The tree as the entity query returns it
  const entities = [...tree].map(([id, { entityType, ...rest }]) => ({
    id,
    ...rest,
    entityType: { label: entityType },
  }));
  let prisma: {
    entityType: { findMany: jest.Mock };
    entity: { findMany: jest.Mock; count: jest.Mock };
    serviceTemplate: { findMany: jest.Mock };
    node: { groupBy: jest.Mock };
    nodeType: { findMany: jest.Mock };
    $transaction: jest.Mock;
  };
  let coverage: ServiceCoverageService;

  beforeEach(() => {
    prisma = {
      entityType: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ id: 'device', label: 'Device' }]),
      },
      entity: { findMany: jest.fn(), count: jest.fn().mockResolvedValue(0) },
      serviceTemplate: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'screen', name: 'Skärmbyte' },
          { id: 'battery', name: 'Batteribyte' },
        ]),
      },
      node: { groupBy: jest.fn().mockResolvedValue([]) },
      nodeType: { findMany: jest.fn().mockResolvedValue([]) },
      $transaction: jest.fn((queries: Promise<unknown>[]) =>
        Promise.all(queries),
      ),
    };
    coverage = new ServiceCoverageService(prisma as unknown as PrismaService);
  });

  it('counts entities per top-level entity and service type', async () => {
    prisma.entity.findMany.mockImplementation(
      ({ select }: { select: Record<string, unknown> }) =>
        Promise.resolve(
          'parentId' in select
            ? entities
            : [
                {
                  id: 'iphone-16',
                  services: [
                    { serviceTemplateId: 'screen' },
                    { serviceTemplateId: 'screen' },
                  ],
                },
                { id: 'galaxy-s24', services: [] },
              ],
        ),
    );
    prisma.node.groupBy.mockResolvedValue([
      { nodeTypeId: 'repair-page', _count: { _all: 1 } },
    ]);
    prisma.nodeType.findMany.mockResolvedValue([
      { id: 'repair-page', label: 'Service' },
    ]);

    expect(await coverage.summary(TENANT)).toEqual({
      entityTypes: [{ id: 'device', label: 'Device' }],
      entities: 2,
      withServices: 1,
      roots: [
        {
          id: 'apple',
          name: 'Apple',
          entityType: 'Brand',
          entities: 1,
          withServices: 1,
        },
        {
          id: 'samsung',
          name: 'Samsung',
          entityType: 'Brand',
          entities: 1,
          withServices: 0,
        },
      ],
      serviceTemplates: [
        { id: 'screen', name: 'Skärmbyte', entities: 1 },
        { id: 'battery', name: 'Batteribyte', entities: 0 },
      ],
      pagesWithoutServices: [
        { nodeTypeId: 'repair-page', label: 'Service', pages: 1 },
      ],
    });
    // Pages count only when their entity offers nothing
    const [groupBy] = prisma.node.groupBy.mock.calls[0] as [
      { where: Prisma.NodeWhereInput },
    ];
    expect(groupBy.where).toMatchObject({
      tenantId: TENANT,
      isActive: true,
      entity: { tenantId: TENANT, services: { none: offeredServiceWhere } },
    });
  });

  describe('entity list', () => {
    const where = async (query: Record<string, unknown>) => {
      prisma.entity.findMany.mockImplementation(
        ({ select }: { select: Record<string, unknown> }) =>
          Promise.resolve('parentId' in select ? entities : []),
      );
      await coverage.entities(TENANT, { page: 1, limit: 50, ...query });
      const [count] = prisma.entity.count.mock.calls[0] as [
        { where: Prisma.EntityWhereInput },
      ];
      return count.where;
    };
    const offering = (serviceTemplateId?: string) =>
      expect.objectContaining({
        isActive: true,
        ...(serviceTemplateId && { serviceTemplateId }),
      }) as Prisma.ServiceWhereInput;

    it('is scoped to the tenant and the entity types services use', async () => {
      expect(await where({})).toMatchObject({
        tenantId: TENANT,
        entityTypeId: { in: ['device'] },
        AND: [],
      });
    });

    it('limits to a top-level entity through the tree', async () => {
      expect((await where({ rootId: 'apple' })).id).toEqual({
        in: ['iphone-series', 'iphone-16'],
      });
    });

    it('finds entities offering no service', async () => {
      expect((await where({ gap: 'no-services' })).AND).toEqual([
        { services: { none: offering() } },
      ]);
    });

    it('finds entities missing any active type, or the one asked for', async () => {
      expect((await where({ gap: 'missing-type' })).AND).toEqual([
        { services: { some: offering() } },
        {
          OR: [
            { services: { none: offering('screen') } },
            { services: { none: offering('battery') } },
          ],
        },
      ]);
      prisma.entity.count.mockClear();
      expect(
        (await where({ gap: 'missing-type', serviceTemplateId: 'screen' })).AND,
      ).toEqual([
        { services: { some: offering() } },
        { OR: [{ services: { none: offering('screen') } }] },
      ]);
    });

    it('finds entities offering a type', async () => {
      expect((await where({ serviceTemplateId: 'screen' })).AND).toEqual([
        { services: { some: offering('screen') } },
      ]);
    });
  });
});
