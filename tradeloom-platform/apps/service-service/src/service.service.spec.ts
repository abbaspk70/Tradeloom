import { Prisma } from '@prisma/client';
import { NotFoundException } from '@nestjs/common';
import { EventBusService, PrismaService } from '@app/shared';
import type {
  CreateServiceDto,
  ServiceSnapshot,
  UpdateServiceDto,
} from '@app/shared';
import { ServiceService } from './service.service';
import { ServiceEvents } from './service-events';
import type { CustomFieldService } from './custom-field.service';
import type { ServiceIntegrity } from './service-integrity';

const TENANT = '11111111-1111-4111-8111-111111111111';

// Payloads after gateway parsing; tests set only the fields they exercise
const asCreate = (dto: Partial<CreateServiceDto>) => dto as CreateServiceDto;
const asUpdate = (dto: Partial<UpdateServiceDto>) => dto as UpdateServiceDto;

// The option, variant and combination rules (service-integrity.spec.ts tests them)
const integrityStub = () => ({
  resolveOption: jest.fn().mockResolvedValue({ id: 'own-option' }),
  assertVariantOfEntity: jest.fn().mockResolvedValue(undefined),
  assertCombinationFree: jest.fn().mockResolvedValue(undefined),
});

// Only the "own-*" ids belong to the caller's tenant
const ownedBy =
  (extra: Record<string, unknown> = {}) =>
  ({ where }: { where: { id: string; tenantId: string } }) =>
    Promise.resolve(
      where.id.startsWith('own-') && where.tenantId === TENANT
        ? { id: where.id, ...extra }
        : null,
    );

describe('ServiceService relation scoping', () => {
  let prisma: {
    serviceTemplate: { findFirst: jest.Mock };
    entity: { findFirst: jest.Mock };
    entityVariant: { findFirst: jest.Mock };
    service: {
      findFirst: jest.Mock;
      findMany: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
    };
  };
  let service: ServiceService;
  let integrity: ReturnType<typeof integrityStub>;

  const createDto = {
    name: 'Battery replacement',
    serviceTemplateId: 'own-template',
    entityId: 'own-entity',
  };

  beforeEach(() => {
    prisma = {
      serviceTemplate: {
        findFirst: jest.fn(ownedBy()),
      },
      entity: { findFirst: jest.fn(ownedBy()) },
      entityVariant: { findFirst: jest.fn(ownedBy()) },
      service: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'own-service',
          serviceTemplateId: 'own-template',
          serviceOptionId: 'own-option',
          entityId: 'own-entity',
          entityVariantId: null,
        }),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockResolvedValue({ id: 'new' }),
        update: jest.fn().mockResolvedValue({ id: 'own-service' }),
      },
    };
    const eventBus = {
      publishServiceEvent: jest.fn(),
    } as unknown as EventBusService;
    integrity = integrityStub();
    service = new ServiceService(
      prisma as unknown as PrismaService,
      eventBus,
      new ServiceEvents(prisma as unknown as PrismaService, eventBus),
      {
        applyChanges: () => Promise.resolve(undefined),
      } as unknown as CustomFieldService,
      integrity as unknown as ServiceIntegrity,
    );
  });

  it.each([
    ['template', { serviceTemplateId: 'foreign-template' }],
    ['entity', { entityId: 'foreign-entity' }],
    ['entity variant', { entityVariantId: 'foreign-variant' }],
  ])("does not create a service on another tenant's %s", async (_, ids) => {
    await expect(
      service.create(TENANT, asCreate({ ...createDto, ...ids })),
    ).rejects.toThrow(NotFoundException);
    expect(prisma.service.create).not.toHaveBeenCalled();
  });

  it.each([
    ['template', { serviceTemplateId: 'foreign-template' }],
    ['entity', { entityId: 'foreign-entity' }],
    ['entity variant', { entityVariantId: 'foreign-variant' }],
  ])("does not move a service to another tenant's %s", async (_, ids) => {
    await expect(
      service.update(TENANT, 'own-service', asUpdate(ids)),
    ).rejects.toThrow(NotFoundException);
    expect(prisma.service.update).not.toHaveBeenCalled();
  });

  it('creates a service on the caller’s own relations', async () => {
    await service.create(
      TENANT,
      asCreate({ ...createDto, entityVariantId: 'own-variant' }),
    );
    expect(prisma.service.create).toHaveBeenCalled();
    expect(prisma.serviceTemplate.findFirst).toHaveBeenCalledWith({
      where: { id: 'own-template', tenantId: TENANT },
      select: { id: true },
    });
    // Its type's only option, its entity's variant, a free combination
    expect(integrity.resolveOption).toHaveBeenCalledWith(
      TENANT,
      'own-template',
      undefined,
    );
    expect(integrity.assertVariantOfEntity).toHaveBeenCalledWith(
      TENANT,
      'own-entity',
      'own-variant',
    );
    expect(integrity.assertCombinationFree).toHaveBeenCalledWith(TENANT, {
      entityId: 'own-entity',
      serviceTemplateId: 'own-template',
      serviceOptionId: 'own-option',
      entityVariantId: 'own-variant',
    });
    expect(prisma.entity.findFirst).toHaveBeenCalledWith({
      where: { id: 'own-entity', tenantId: TENANT },
      select: { id: true },
    });
    expect(prisma.entityVariant.findFirst).toHaveBeenCalledWith({
      where: { id: 'own-variant', tenantId: TENANT },
      select: { id: true },
    });
  });

  it('clears the entity variant without looking one up', async () => {
    await service.update(
      TENANT,
      'own-service',
      asUpdate({ entityVariantId: null }),
    );
    expect(prisma.entityVariant.findFirst).not.toHaveBeenCalled();
    expect(prisma.service.update).toHaveBeenCalled();
  });

  it('gives a service moved to another type an option of that type', async () => {
    integrity.resolveOption.mockResolvedValue({ id: 'own-option-2' });
    await service.update(
      TENANT,
      'own-service',
      asUpdate({ serviceTemplateId: 'own-template-2' }),
    );
    expect(integrity.resolveOption).toHaveBeenCalledWith(
      TENANT,
      'own-template-2',
      undefined,
    );
    expect(integrity.assertCombinationFree).toHaveBeenCalledWith(
      TENANT,
      {
        entityId: 'own-entity',
        serviceTemplateId: 'own-template-2',
        serviceOptionId: 'own-option-2',
        entityVariantId: null,
      },
      'own-service',
    );
    const [{ data }] = prisma.service.update.mock.calls[0] as [
      { data: Record<string, unknown> },
    ];
    expect(data.serviceOption).toEqual({ connect: { id: 'own-option-2' } });
  });

  it('checks nothing more for a change that keeps the combination', async () => {
    await service.update(TENANT, 'own-service', asUpdate({ price: 499 }));
    expect(integrity.resolveOption).not.toHaveBeenCalled();
    expect(integrity.assertCombinationFree).not.toHaveBeenCalled();
    const [{ data }] = prisma.service.update.mock.calls[0] as [
      { data: Record<string, unknown> },
    ];
    expect(data.serviceOption).toBeUndefined();
  });
});

describe('ServiceService.findPage', () => {
  it('filters, searches and pages in the database', async () => {
    const prisma = {
      service: {
        findMany: jest.fn().mockResolvedValue([{ id: 's1' }]),
        count: jest.fn().mockResolvedValue(61),
      },
      $transaction: jest.fn((queries: Promise<unknown>[]) =>
        Promise.all(queries),
      ),
    };
    const service = new ServiceService(
      prisma as unknown as PrismaService,
      {} as EventBusService,
      {} as ServiceEvents,
      {
        applyChanges: () => Promise.resolve(undefined),
      } as unknown as CustomFieldService,
      {} as ServiceIntegrity,
    );

    const page = await service.findPage(TENANT, {
      page: 2,
      limit: 20,
      search: 'battery',
      serviceTemplateId: 'tpl-1',
      isActive: false,
    });

    const where = {
      tenantId: TENANT,
      serviceTemplateId: 'tpl-1',
      isActive: false,
      OR: [
        { name: { contains: 'battery', mode: 'insensitive' } },
        { slug: { contains: 'battery', mode: 'insensitive' } },
        { sku: { contains: 'battery', mode: 'insensitive' } },
      ],
    };
    expect(prisma.service.findMany).toHaveBeenCalledWith({
      where,
      include: {
        serviceTemplate: true,
        serviceOption: true,
        entity: true,
        entityVariant: true,
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      skip: 20,
      take: 20,
    });
    expect(prisma.service.count).toHaveBeenCalledWith({ where });
    expect(page.meta).toEqual({ total: 61, page: 2, limit: 20, totalPages: 4 });
  });
});

describe('ServiceEvents.publishBulk (bulk import events)', () => {
  it('sends updated services with how they were, tenant-scoped', async () => {
    const prisma = {
      service: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ id: 'created' }, { id: 'updated' }]),
      },
    };
    const events = new ServiceEvents(
      prisma as unknown as PrismaService,
      {} as EventBusService,
    );
    const publish = jest.spyOn(events, 'publish').mockResolvedValue(undefined);
    const before = { entityId: 'device1', price: 499 } as ServiceSnapshot;

    await events.publishBulk(
      TENANT,
      ['created'],
      new Map([['updated', before]]),
    );

    expect(prisma.service.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId: TENANT, id: { in: ['created', 'updated'] } },
      }),
    );
    expect(publish.mock.calls).toEqual([
      [TENANT, { id: 'created' }, 'created', undefined],
      [TENANT, { id: 'updated' }, 'updated', before],
    ]);
  });
});

describe('ServiceService.bulkUpdate', () => {
  const OWN = [
    '22222222-2222-4222-8222-222222222221',
    '22222222-2222-4222-8222-222222222222',
  ];
  const row = (id: string, index = 0) => ({
    id,
    tenantId: TENANT,
    // The second service has no price
    price: index === 0 ? new Prisma.Decimal('1299') : null,
  });

  const setup = (found: string[]) => {
    const prisma = {
      service: {
        findMany: jest.fn().mockResolvedValue(found.map(row)),
        updateMany: jest.fn((args: unknown) =>
          Promise.resolve({ count: found.length, args }),
        ),
      },
      $transaction: jest.fn((updates: Promise<{ count: number }>[]) =>
        Promise.all(updates.map((update) => update.then(() => ({ count: 1 })))),
      ),
    };
    const events = { publishBulk: jest.fn() };
    const service = new ServiceService(
      prisma as unknown as PrismaService,
      {} as EventBusService,
      events as unknown as ServiceEvents,
      {
        applyChanges: () => Promise.resolve(undefined),
      } as unknown as CustomFieldService,
      {} as ServiceIntegrity,
    );
    return { prisma, events, service };
  };

  it('updates only the tenant’s services and publishes each with its row before', async () => {
    const { prisma, events, service } = setup(OWN);

    const result = await service.bulkUpdate(TENANT, {
      ids: [...OWN, OWN[0]],
      data: { availability: 'order', priceIsFrom: undefined, leadTimeDays: 3 },
    });

    expect(result).toEqual({ updated: 2, skipped: [] });
    expect(prisma.service.findMany).toHaveBeenCalledWith({
      where: { tenantId: TENANT, id: { in: OWN } },
    });
    expect(prisma.service.updateMany).toHaveBeenCalledWith({
      where: { tenantId: TENANT, id: { in: OWN } },
      data: { availability: 'order', priceIsFrom: undefined, leadTimeDays: 3 },
    });
    const [tenant, created, updated] = events.publishBulk.mock.calls[0] as [
      string,
      string[],
      Map<string, ServiceSnapshot>,
    ];
    expect([tenant, created, [...updated.keys()]]).toEqual([TENANT, [], OWN]);
  });

  it('sets a percentage off each service’s own price, rounded, in one transaction', async () => {
    const { prisma, service } = setup(OWN);
    const result = await service.bulkUpdate(TENANT, {
      ids: OWN,
      data: {
        availability: undefined,
        priceIsFrom: undefined,
        campaign: {
          mode: 'percentOff',
          percent: 10,
          startsAt: '2026-12-01T00:00:00.000Z',
          endsAt: null,
        },
      },
    });
    expect(result).toEqual({ updated: 2, skipped: [] });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.service.updateMany.mock.calls.map(([args]) => args)).toEqual([
      {
        where: { tenantId: TENANT, id: OWN[0] },
        data: {
          campaignPrice: 1169,
          campaignStartsAt: new Date('2026-12-01T00:00:00.000Z'),
          campaignEndsAt: null,
        },
      },
      // No price: no campaign
      {
        where: { tenantId: TENANT, id: OWN[1] },
        data: {
          campaignPrice: null,
          campaignStartsAt: new Date('2026-12-01T00:00:00.000Z'),
          campaignEndsAt: null,
        },
      },
    ]);
  });

  it('sets one campaign price for all, or clears the campaign, in one update', async () => {
    const { prisma, service } = setup(OWN);
    await service.bulkUpdate(TENANT, {
      ids: OWN,
      data: {
        availability: undefined,
        priceIsFrom: undefined,
        campaign: { mode: 'price', price: 999 },
      },
    });
    await service.bulkUpdate(TENANT, {
      ids: OWN,
      data: {
        availability: 'in_stock',
        priceIsFrom: undefined,
        campaign: { mode: 'clear' },
      },
    });
    expect(prisma.service.updateMany.mock.calls.map(([args]) => args)).toEqual([
      {
        where: { tenantId: TENANT, id: { in: OWN } },
        data: {
          campaignPrice: 999,
          campaignStartsAt: null,
          campaignEndsAt: null,
        },
      },
      {
        where: { tenantId: TENANT, id: { in: OWN } },
        data: {
          availability: 'in_stock',
          campaignPrice: null,
          campaignStartsAt: null,
          campaignEndsAt: null,
        },
      },
    ]);
  });

  it('leaves out and reports a service the campaign would not make cheaper', async () => {
    const { prisma, events, service } = setup(OWN);
    // 1299 for the first; the second has no price, so any campaign is allowed
    const result = await service.bulkUpdate(TENANT, {
      ids: OWN,
      data: {
        availability: undefined,
        priceIsFrom: undefined,
        campaign: { mode: 'price', price: 1299 },
      },
    });
    expect(result).toEqual({
      updated: 2,
      skipped: [{ id: OWN[0], name: undefined }],
    });
    expect(prisma.service.updateMany).toHaveBeenCalledWith({
      where: { tenantId: TENANT, id: { in: [OWN[1]] } },
      data: {
        campaignPrice: 1299,
        campaignStartsAt: null,
        campaignEndsAt: null,
      },
    });
    const [, , published] = events.publishBulk.mock.calls[0] as [
      string,
      unknown,
      Map<string, unknown>,
    ];
    expect([...published.keys()]).toEqual([OWN[1]]);
  });

  it('changes nothing when an id belongs to another tenant or does not exist', async () => {
    const { prisma, events, service } = setup([OWN[0]]);

    await expect(
      service.bulkUpdate(TENANT, {
        ids: OWN,
        data: { availability: 'unavailable', priceIsFrom: undefined },
      }),
    ).rejects.toThrow(NotFoundException);
    expect(prisma.service.updateMany).not.toHaveBeenCalled();
    expect(events.publishBulk).not.toHaveBeenCalled();
  });
});
