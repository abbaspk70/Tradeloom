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
    const page = await service.findPage(TENANT, { page: 2, limit: 2 });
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
});
