import { NotFoundException } from '@nestjs/common';
import {
  CreateShopLocationSchema,
  UpdateShopLocationSchema,
} from '@app/shared';
import type { EventBusService, PrismaService } from '@app/shared';
import { ShopLocationService } from './shop-location.service';

describe('ShopLocationService', () => {
  const prisma = {
    shopLocation: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      aggregate: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      delete: jest.fn(),
    },
    $transaction: jest.fn(),
  };
  const eventBus = { publishLocationEvent: jest.fn() };
  const service = new ShopLocationService(
    prisma as unknown as PrismaService,
    eventBus as unknown as EventBusService,
  );
  beforeEach(() => jest.resetAllMocks());

  it('creates a location first in the list, with a slug from its name', async () => {
    prisma.shopLocation.aggregate.mockResolvedValue({ _max: { position: 2 } });
    prisma.shopLocation.create.mockResolvedValue({ id: 'l9' });
    await service.create(
      't1',
      CreateShopLocationSchema.parse({
        name: 'PhoneNeed Odengatan',
        street: 'Odengatan 27',
        postalCode: '113 51',
        city: 'Stockholm',
      }),
    );
    expect(prisma.shopLocation.aggregate).toHaveBeenCalledWith({
      where: { tenantId: 't1' },
      _max: { position: true },
    });
    expect(prisma.shopLocation.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId: 't1',
        slug: 'phoneneed-odengatan',
        position: 3,
        openingHours: {},
      }) as unknown,
    });
    expect(eventBus.publishLocationEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'created', resourceId: 'l9' }),
    );
  });

  it('changes or deletes only a location of the caller’s tenant', async () => {
    prisma.shopLocation.findFirst.mockResolvedValue(null);
    await expect(
      service.update(
        't1',
        'l2',
        UpdateShopLocationSchema.parse({ city: 'Malmö' }),
      ),
    ).rejects.toThrow(NotFoundException);
    await expect(service.delete('t1', 'l2')).rejects.toThrow(NotFoundException);
    expect(prisma.shopLocation.findFirst).toHaveBeenCalledWith({
      where: { id: 'l2', tenantId: 't1' },
    });
    expect(prisma.shopLocation.update).not.toHaveBeenCalled();
    expect(prisma.shopLocation.delete).not.toHaveBeenCalled();
  });

  it('reorders within the tenant, first id highest', async () => {
    prisma.shopLocation.updateMany.mockImplementation((args: unknown) => args);
    prisma.$transaction.mockResolvedValue([]);
    prisma.shopLocation.findMany.mockResolvedValue([]);
    await service.reorder('t1', ['a', 'b']);
    expect(prisma.$transaction).toHaveBeenCalledWith([
      { where: { id: 'a', tenantId: 't1' }, data: { position: 1 } },
      { where: { id: 'b', tenantId: 't1' }, data: { position: 0 } },
    ]);
  });

  it('announces each write after it, with the row from before', async () => {
    const row = {
      id: 'l1',
      name: 'A',
      slug: 'a',
      position: 0,
      openingHours: {},
    };
    prisma.shopLocation.findFirst.mockResolvedValue(row);
    prisma.shopLocation.update.mockResolvedValue({ ...row, name: 'B' });
    await service.update(
      't1',
      'l1',
      UpdateShopLocationSchema.parse({ name: 'B' }),
    );
    expect(eventBus.publishLocationEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 't1',
        resourceType: 'location',
        resourceId: 'l1',
        action: 'updated',
        data: null,
        previous: expect.objectContaining({ name: 'A' }) as unknown,
      }),
    );
    await service.delete('t1', 'l1');
    expect(eventBus.publishLocationEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({ action: 'deleted', resourceId: 'l1' }),
    );
  });

  it('re-syncs only the locations a reorder moved', async () => {
    prisma.shopLocation.findMany
      .mockResolvedValueOnce([
        { id: 'a', position: 1 },
        { id: 'b', position: 0 },
        { id: 'c', position: 2 },
      ])
      .mockResolvedValueOnce([
        { id: 'a', position: 0 },
        { id: 'b', position: 1 },
        { id: 'c', position: 2 },
      ]);
    prisma.$transaction.mockResolvedValue([]);
    await service.reorder('t1', ['c', 'b', 'a']);
    expect(
      eventBus.publishLocationEvent.mock.calls.map(
        ([event]: [{ resourceId: string }]) => event.resourceId,
      ),
    ).toEqual(['a', 'b']);
  });
});
