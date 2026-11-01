import { NotFoundException } from '@nestjs/common';
import { EventBusService, PrismaService } from '@app/shared';
import type { CreateServiceDto, UpdateServiceDto } from '@app/shared';
import { ServiceService } from './service.service';

const TENANT = '11111111-1111-4111-8111-111111111111';

// Payloads after gateway parsing; tests set only the fields they exercise
const asCreate = (dto: Partial<CreateServiceDto>) => dto as CreateServiceDto;
const asUpdate = (dto: Partial<UpdateServiceDto>) => dto as UpdateServiceDto;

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

  const createDto = {
    name: 'Battery replacement',
    serviceTemplateId: 'own-template',
    entityId: 'own-entity',
  };

  beforeEach(() => {
    prisma = {
      serviceTemplate: {
        findFirst: jest.fn(
          ownedBy({ hasVariants: false, variantSchema: null }),
        ),
      },
      entity: { findFirst: jest.fn(ownedBy()) },
      entityVariant: { findFirst: jest.fn(ownedBy()) },
      service: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'own-service',
          serviceTemplate: { hasVariants: false, variantSchema: null },
        }),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockResolvedValue({ id: 'new' }),
        update: jest.fn().mockResolvedValue({ id: 'own-service' }),
      },
    };
    service = new ServiceService(
      prisma as unknown as PrismaService,
      { publishServiceEvent: jest.fn() } as unknown as EventBusService,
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
      include: { serviceTemplate: true, entity: true, entityVariant: true },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      skip: 20,
      take: 20,
    });
    expect(prisma.service.count).toHaveBeenCalledWith({ where });
    expect(page.meta).toEqual({ total: 61, page: 2, limit: 20, totalPages: 4 });
  });
});

describe('ServiceService bulk import events', () => {
  it('sends updated services with how they were, tenant-scoped', async () => {
    const prisma = {
      service: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ id: 'created' }, { id: 'updated' }]),
      },
    };
    const service = new ServiceService(
      prisma as unknown as PrismaService,
      {} as EventBusService,
    );
    const internals = service as unknown as {
      emitBulkServiceEvents(
        tenantId: string,
        created: string[],
        updated: Map<string, unknown>,
      ): Promise<void>;
      emitServiceEvent: jest.Mock;
    };
    internals.emitServiceEvent = jest.fn().mockResolvedValue(undefined);
    const before = { entityId: 'device1', price: 499 };

    await internals.emitBulkServiceEvents(
      TENANT,
      ['created'],
      new Map([['updated', before]]),
    );

    expect(prisma.service.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId: TENANT, id: { in: ['created', 'updated'] } },
      }),
    );
    expect(internals.emitServiceEvent.mock.calls).toEqual([
      [TENANT, { id: 'created' }, 'created', undefined],
      [TENANT, { id: 'updated' }, 'updated', before],
    ]);
  });
});
