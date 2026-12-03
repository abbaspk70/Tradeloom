import { ClientProxy } from '@nestjs/microservices';
import { EventBusService, NODE_TREE_COLUMNS, PrismaService } from '@app/shared';
import { NodeService } from './node.service';
import { NodeEvents } from './node-events';
import type { ConfigService } from '@nestjs/config';

// Our Cloudinary account, as the services read it from config
const CLOUD_CONFIG = {
  get: () => 'tradeloom',
} as unknown as ConfigService;

const TENANT = '11111111-1111-4111-8111-111111111111';

describe('NodeService lists', () => {
  const findMany = jest.fn();
  const count = jest.fn().mockResolvedValue(3);
  const prisma = {
    node: { findMany, count },
    $transaction: (queries: Promise<unknown>[]) => Promise.all(queries),
  };
  const service = new NodeService(
    prisma as unknown as PrismaService,
    {} as ClientProxy,
    {} as EventBusService,
    {} as NodeEvents,
    CLOUD_CONFIG,
  );

  beforeEach(() => findMany.mockReset());

  it('builds the tree from the tree columns only, in the caller’s tenant', async () => {
    findMany.mockResolvedValue([
      { id: 'root', parentId: null, name: 'Root' },
      { id: 'child', parentId: 'root', name: 'Child' },
    ]);
    const tree = await service.findTree(TENANT);
    expect(findMany).toHaveBeenCalledWith({
      where: { tenantId: TENANT },
      select: NODE_TREE_COLUMNS,
      orderBy: [{ position: 'desc' }, { id: 'asc' }],
    });
    expect(NODE_TREE_COLUMNS).not.toHaveProperty('descriptionHtml');
    expect(tree).toHaveLength(1);
    expect(tree[0].children.map((child) => child.id)).toEqual(['child']);
  });

  it('pages the whole nodes of the caller’s tenant in a total order', async () => {
    findMany.mockResolvedValue([{ id: 'n3' }]);
    const page = await service.findPage(TENANT, {
      page: 2,
      limit: 2,
      sort: 'name',
    });
    expect(findMany).toHaveBeenCalledWith({
      where: { tenantId: TENANT },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      skip: 2,
      take: 2,
    });
    expect(count).toHaveBeenCalledWith({ where: { tenantId: TENANT } });
    expect(page).toEqual({
      data: [{ id: 'n3' }],
      meta: { total: 3, page: 2, limit: 2, totalPages: 2 },
    });
  });

  it('filters by search, parent, group, type and entity, in list order', async () => {
    findMany.mockResolvedValue([]);
    const ids = {
      group: '22222222-2222-4222-8222-222222222222',
      type: '33333333-3333-4333-8333-333333333333',
      entity: '44444444-4444-4444-8444-444444444444',
    };
    await service.findPage(TENANT, {
      page: 1,
      limit: 50,
      sort: 'position',
      search: 'iPhone',
      parentId: 'root',
      nodeGroupId: ids.group,
      nodeTypeId: ids.type,
      entityId: ids.entity,
    });
    const where = {
      tenantId: TENANT,
      parentId: null,
      nodeGroupId: ids.group,
      nodeTypeId: ids.type,
      entityId: ids.entity,
      OR: [
        { name: { contains: 'iPhone', mode: 'insensitive' } },
        { slug: { contains: 'iPhone', mode: 'insensitive' } },
      ],
    };
    expect(findMany).toHaveBeenCalledWith({
      where,
      orderBy: [{ position: 'desc' }, { id: 'asc' }],
      skip: 0,
      take: 50,
    });
    expect(count).toHaveBeenCalledWith({ where });
  });

  it('lists a parent’s children', async () => {
    findMany.mockResolvedValue([]);
    const parentId = '55555555-5555-4555-8555-555555555555';
    await service.findPage(TENANT, {
      page: 1,
      limit: 50,
      sort: 'name',
      parentId,
    });
    expect(findMany.mock.calls[0]).toMatchObject([
      { where: { tenantId: TENANT, parentId } },
    ]);
  });
});
