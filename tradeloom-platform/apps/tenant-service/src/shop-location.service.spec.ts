import { NotFoundException } from '@nestjs/common';
import {
  CreateShopLocationSchema,
  UpdateShopLocationSchema,
} from '@app/shared';
import type { PrismaService } from '@app/shared';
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
  const service = new ShopLocationService(prisma as unknown as PrismaService);
  beforeEach(() => jest.resetAllMocks());

  it('creates a location first in the list, with a slug from its name', async () => {
    prisma.shopLocation.aggregate.mockResolvedValue({ _max: { position: 2 } });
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
});
