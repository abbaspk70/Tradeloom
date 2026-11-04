import type { Prisma } from '@prisma/client';
import { offeredServiceWhere } from '@app/shared';
import type { PrismaService } from '@app/shared';
import {
  ServiceCoverageService,
  descendantsOf,
  rootOf,
} from './service-coverage.service';

const TENANT = '11111111-1111-4111-8111-111111111111';

// apple > iphone-series > iphone-16; samsung > galaxy-s24; a two-record cycle
const tree = new Map([
  ['apple', { name: 'Apple', parentId: null }],
  ['iphone-series', { name: 'iPhone', parentId: 'apple' }],
  ['iphone-16', { name: 'iPhone 16', parentId: 'iphone-series' }],
  ['samsung', { name: 'Samsung', parentId: null }],
  ['galaxy-s24', { name: 'Galaxy S24', parentId: 'samsung' }],
  ['loop-a', { name: 'A', parentId: 'loop-b' }],
  ['loop-b', { name: 'B', parentId: 'loop-a' }],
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
  const entities = [...tree].map(([id, entry]) => ({ id, ...entry }));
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
      entityType: { findMany: jest.fn().mockResolvedValue([{ id: 'device' }]) },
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

  it('counts devices per brand and repair type', async () => {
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
      devices: 2,
      withRepairs: 1,
      roots: [
        { id: 'apple', name: 'Apple', devices: 1, withRepairs: 1 },
        { id: 'samsung', name: 'Samsung', devices: 1, withRepairs: 0 },
      ],
      serviceTemplates: [
        { id: 'screen', name: 'Skärmbyte', devices: 1 },
        { id: 'battery', name: 'Batteribyte', devices: 0 },
      ],
      pagesWithoutRepairs: [
        { nodeTypeId: 'repair-page', label: 'Service', pages: 1 },
      ],
    });
    // Pages count only when their device offers nothing
    const [groupBy] = prisma.node.groupBy.mock.calls[0] as [
      { where: Prisma.NodeWhereInput },
    ];
    expect(groupBy.where).toMatchObject({
      tenantId: TENANT,
      isActive: true,
      entity: { tenantId: TENANT, services: { none: offeredServiceWhere } },
    });
  });

  describe('device list', () => {
    const where = async (query: Record<string, unknown>) => {
      prisma.entity.findMany.mockImplementation(
        ({ select }: { select: Record<string, unknown> }) =>
          Promise.resolve('parentId' in select ? entities : []),
      );
      await coverage.devices(TENANT, { page: 1, limit: 50, ...query });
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

    it('is scoped to the tenant and the device types', async () => {
      expect(await where({})).toMatchObject({
        tenantId: TENANT,
        entityTypeId: { in: ['device'] },
        AND: [],
      });
    });

    it('limits to a brand through the tree', async () => {
      expect((await where({ rootId: 'apple' })).id).toEqual({
        in: ['iphone-series', 'iphone-16'],
      });
    });

    it('finds devices offering no repair', async () => {
      expect((await where({ gap: 'no-repairs' })).AND).toEqual([
        { services: { none: offering() } },
      ]);
    });

    it('finds devices missing any active type, or the one asked for', async () => {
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

    it('finds devices offering a type', async () => {
      expect((await where({ serviceTemplateId: 'screen' })).AND).toEqual([
        { services: { some: offering('screen') } },
      ]);
    });
  });
});
