import { ClientProxy } from '@nestjs/microservices';
import { EventBusService, PrismaService } from '@app/shared';
import { NodeService } from './node.service';
import { NodeGroupService } from './node-group.service';

const TENANT = '11111111-1111-4111-8111-111111111111';

const nodeRow = (id: string, parentId: string | null) => ({
  id,
  tenantId: TENANT,
  parentId,
  entityId: null,
  nodeGroupId: null,
  nodeTypeId: null,
  name: id,
  slug: id,
  title: null,
  shortDescription: null,
  descriptionHtml: null,
  image: null,
  seoTitle: null,
  seoDescription: null,
  isActive: true,
  isPrimary: false,
  isMenuItem: true,
  position: 0,
});

describe('NodeService.delete', () => {
  const children: Record<string, string[]> = {
    hemteknik: ['gaming', 'natverk'],
  };
  type Where = { parentId?: { in: string[] }; id?: { in: string[] } };
  const prisma = {
    node: {
      findFirst: jest.fn().mockResolvedValue(nodeRow('hemteknik', null)),
      // Children of some parents (descendant walk), or rows by id
      findMany: jest.fn(({ where }: { where: Where }) =>
        Promise.resolve(
          where.parentId
            ? where.parentId.in.flatMap((id) =>
                (children[id] ?? []).map((child) => ({ id: child })),
              )
            : (where.id?.in ?? []).map((id) => nodeRow(id, 'hemteknik')),
        ),
      ),
      delete: jest.fn().mockResolvedValue({}),
    },
  };
  const eventBus = { publishNodeEvent: jest.fn(), announceCascade: jest.fn() };
  const service = new NodeService(
    prisma as unknown as PrismaService,
    {} as ClientProxy,
    eventBus as unknown as EventBusService,
  );

  it('refuses to delete a node with children until confirmed, then announces them', async () => {
    await expect(
      service.deleteImpact(TENANT, 'hemteknik'),
    ).resolves.toMatchObject({ nodes: 2 });
    await expect(service.delete(TENANT, 'hemteknik', false)).rejects.toThrow(
      'Also deletes 2 child nodes',
    );
    expect(prisma.node.delete).not.toHaveBeenCalled();
    expect(eventBus.announceCascade).not.toHaveBeenCalled();

    await service.delete(TENANT, 'hemteknik', true);
    expect(prisma.node.delete).toHaveBeenCalledWith({
      where: { id: 'hemteknik' },
    });
    const [, cause, effects] = eventBus.announceCascade.mock.calls[0] as [
      string,
      string,
      { nodes: { id: string; previous: { slug: string } }[] },
    ];
    expect(cause).toBe('node:hemteknik');
    expect(
      effects.nodes.map(({ id, previous }) => [id, previous.slug]),
    ).toEqual([
      ['gaming', 'gaming'],
      ['natverk', 'natverk'],
    ]);
  });
});

describe('NodeGroupService.delete', () => {
  it('refuses to delete a group that nodes still use', async () => {
    const prisma = {
      nodeGroup: {
        findFirst: jest.fn().mockResolvedValue({ id: 'g1', tenantId: TENANT }),
        delete: jest.fn(),
      },
      node: { count: jest.fn().mockResolvedValue(446) },
    };
    const service = new NodeGroupService(
      prisma as unknown as PrismaService,
      {} as EventBusService,
    );
    await expect(service.delete(TENANT, 'g1')).rejects.toThrow(
      'This node group is used by 446 nodes. Move them to another node group first.',
    );
    expect(prisma.nodeGroup.delete).not.toHaveBeenCalled();
    expect(prisma.node.count).toHaveBeenCalledWith({
      where: { tenantId: TENANT, nodeGroupId: 'g1' },
    });
  });
});

describe('NodeService bulk import events', () => {
  it('sends updated nodes with how they were, tenant-scoped', async () => {
    const prisma = {
      node: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ id: 'created' }, { id: 'updated' }]),
      },
    };
    const service = new NodeService(
      prisma as unknown as PrismaService,
      {} as ClientProxy,
      {} as EventBusService,
    );
    const internals = service as unknown as {
      emitBulkNodeEvents(
        tenantId: string,
        created: { id: string }[],
        updated: { id: string }[],
        previousById: Map<string, unknown>,
      ): Promise<void>;
      emitNodeEvent: jest.Mock;
    };
    internals.emitNodeEvent = jest.fn().mockResolvedValue(undefined);
    const before = { slug: 'old-slug' };

    await internals.emitBulkNodeEvents(
      TENANT,
      [{ id: 'created' }],
      [{ id: 'updated' }],
      new Map([['updated', before]]),
    );

    expect(prisma.node.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId: TENANT, id: { in: ['created', 'updated'] } },
      }),
    );
    expect(internals.emitNodeEvent.mock.calls).toEqual([
      [TENANT, { id: 'created' }, 'created', undefined],
      [TENANT, { id: 'updated' }, 'updated', before],
    ]);
  });
});
