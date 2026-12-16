import { ConflictException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '@app/shared';
import { EntityAttributeValueService } from './entity-attribute-value.service';
import type { EntityEvents } from './entity-events';

const TENANT = '11111111-1111-4111-8111-111111111111';
const ENTITY = 'e1';

describe('EntityAttributeValueService', () => {
  let prisma: {
    entity: { findFirst: jest.Mock; updateMany: jest.Mock };
    attributeValue: { findMany: jest.Mock };
    entityAttributeValue: {
      findUnique: jest.Mock;
      findMany: jest.Mock;
      create: jest.Mock;
      createMany: jest.Mock;
      deleteMany: jest.Mock;
    };
    tradeInBasePrice: { findMany: jest.Mock };
    $transaction: jest.Mock;
  };
  let service: EntityAttributeValueService;
  let events: { snapshots: jest.Mock; publishChanged: jest.Mock };
  const before = new Map([[ENTITY, { name: 'iPhone 15' }]]);

  beforeEach(() => {
    prisma = {
      entity: {
        findFirst: jest.fn().mockResolvedValue({ id: ENTITY }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      // Only av-own belongs to the caller's tenant
      attributeValue: {
        findMany: jest.fn(({ where }: { where: { id: { in: string[] } } }) =>
          Promise.resolve(
            where.id.in.filter((id) => id === 'av-own').map((id) => ({ id })),
          ),
        ),
      },
      entityAttributeValue: {
        findUnique: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockResolvedValue({ id: 'link' }),
        createMany: jest.fn(),
        deleteMany: jest.fn(),
      },
      tradeInBasePrice: { findMany: jest.fn().mockResolvedValue([]) },
      $transaction: jest.fn(),
    };
    prisma.$transaction.mockImplementation(
      (work: ((tx: typeof prisma) => Promise<unknown>) | Promise<unknown>[]) =>
        typeof work === 'function' ? work(prisma) : Promise.all(work),
    );
    events = {
      snapshots: jest.fn().mockResolvedValue(before),
      publishChanged: jest.fn(),
    };
    service = new EntityAttributeValueService(
      prisma as unknown as PrismaService,
      events as unknown as EntityEvents,
    );
  });

  it('reads several entities’ values in one tenant-scoped query', async () => {
    await service.findForEntities(TENANT, ['e1', 'e2']);
    expect(prisma.entityAttributeValue.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId: TENANT, entityId: { in: ['e1', 'e2'] } },
      }),
    );
    // Bounded by the 100-id limit, never capped: an export must not lose values
    const [args] = prisma.entityAttributeValue.findMany.mock.calls[0] as [
      Record<string, unknown>,
    ];
    expect('take' in args).toBe(false);
  });

  it("does not link another tenant's attribute value", async () => {
    await expect(
      service.addEntityAttribute(TENANT, ENTITY, 'av-foreign'),
    ).rejects.toThrow(NotFoundException);
    expect(prisma.attributeValue.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: { in: ['av-foreign'] }, tenantId: TENANT },
      }),
    );
    expect(prisma.entityAttributeValue.create).not.toHaveBeenCalled();
    expect(events.publishChanged).not.toHaveBeenCalled();
  });

  it('publishes the entity with its snapshot from before each link change', async () => {
    await service.setEntityAttributes(TENANT, ENTITY, ['av-own']);
    await service.addEntityAttribute(TENANT, ENTITY, 'av-own');
    prisma.entityAttributeValue.findUnique.mockResolvedValue({ id: 'link' });
    Object.assign(prisma.entityAttributeValue, { delete: jest.fn() });
    await service.removeEntityAttribute(TENANT, ENTITY, 'av-own');

    expect(events.snapshots.mock.calls).toEqual([
      [TENANT, { id: ENTITY }],
      [TENANT, { id: ENTITY }],
      [TENANT, { id: ENTITY }],
    ]);
    expect(events.publishChanged.mock.calls).toEqual([
      [TENANT, before],
      [TENANT, before],
      [TENANT, before],
    ]);
  });

  it('links an attribute value of the caller', async () => {
    await service.addEntityAttribute(TENANT, ENTITY, 'av-own');
    expect(prisma.entityAttributeValue.create).toHaveBeenCalled();
  });

  it('rejects a set containing any foreign id before deleting existing links', async () => {
    await expect(
      service.setEntityAttributes(TENANT, ENTITY, ['av-own', 'av-foreign']),
    ).rejects.toThrow(NotFoundException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.entityAttributeValue.deleteMany).not.toHaveBeenCalled();
  });

  it('accepts duplicate ids of the caller', async () => {
    await service.setEntityAttributes(TENANT, ENTITY, ['av-own', 'av-own']);
    expect(prisma.entityAttributeValue.deleteMany).toHaveBeenCalledWith({
      where: { entityId: ENTITY, tenantId: TENANT },
    });
  });

  it('refuses unassigning sizes that have trade-in prices', async () => {
    prisma.tradeInBasePrice.findMany.mockResolvedValue([
      { attributeValue: { label: '256 GB' } },
    ]);
    await expect(
      service.setEntityAttributes(TENANT, ENTITY, ['av-own']),
    ).rejects.toThrow(ConflictException);
    expect(prisma.tradeInBasePrice.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          AND: [
            { attributeValueId: { notIn: ['av-own'] } },
            {
              tenantId: TENANT,
              entityId: ENTITY,
              attributeValueId: { not: null },
            },
          ],
        },
      }),
    );
    expect(prisma.entityAttributeValue.deleteMany).not.toHaveBeenCalled();

    prisma.entityAttributeValue.findUnique.mockResolvedValue({ id: 'link' });
    const remove = jest.fn();
    Object.assign(prisma.entityAttributeValue, { delete: remove });
    await expect(
      service.removeEntityAttribute(TENANT, ENTITY, 'av-own'),
    ).rejects.toThrow(ConflictException);
    expect(remove).not.toHaveBeenCalled();
  });

  it('marks the entity edited on every link change, so older drafts go stale', async () => {
    await service.setEntityAttributes(TENANT, ENTITY, ['av-own']);
    await service.addEntityAttribute(TENANT, ENTITY, 'av-own');
    prisma.entityAttributeValue.findUnique.mockResolvedValue({ id: 'link' });
    Object.assign(prisma.entityAttributeValue, { delete: jest.fn() });
    await service.removeEntityAttribute(TENANT, ENTITY, 'av-own');
    await service.replaceEntityAttributes(
      TENANT,
      ENTITY,
      ['attr1'],
      ['av-own'],
    );

    expect(prisma.entity.updateMany).toHaveBeenCalledTimes(4);
    for (const [args] of prisma.entity.updateMany.mock.calls as [
      { where: unknown; data: { updatedAt: unknown } },
    ][]) {
      expect(args.where).toEqual({ id: ENTITY, tenantId: TENANT });
      expect(args.data.updatedAt).toBeInstanceOf(Date);
    }
  });

  it('replaces only the named attributes’ values, scoped to the tenant', async () => {
    await service.replaceEntityAttributes(
      TENANT,
      ENTITY,
      ['attr1'],
      ['av-own'],
    );

    expect(prisma.entityAttributeValue.deleteMany).toHaveBeenCalledWith({
      where: {
        tenantId: TENANT,
        entityId: ENTITY,
        attributeValue: { attributeId: { in: ['attr1'] } },
      },
    });
    expect(prisma.entityAttributeValue.createMany).toHaveBeenCalledWith({
      data: [
        { tenantId: TENANT, entityId: ENTITY, attributeValueId: 'av-own' },
      ],
    });
    expect(events.publishChanged).toHaveBeenCalledWith(TENANT, before);
  });

  it('refuses replacing with another tenant’s value before writing', async () => {
    await expect(
      service.replaceEntityAttributes(
        TENANT,
        ENTITY,
        ['attr1'],
        ['av-foreign'],
      ),
    ).rejects.toThrow(NotFoundException);
    expect(prisma.entityAttributeValue.deleteMany).not.toHaveBeenCalled();
  });
});
