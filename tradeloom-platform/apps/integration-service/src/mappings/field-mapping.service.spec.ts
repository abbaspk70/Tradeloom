import { NotFoundException } from '@nestjs/common';
import { PrismaService } from '@app/shared';
import type { CreateFieldMappingDto, UpdateFieldMappingDto } from '@app/shared';
import { Prisma } from '@prisma/client';
import { FieldMappingService } from './field-mapping.service';

const TENANT = '11111111-1111-4111-8111-111111111111';

describe('FieldMappingService', () => {
  let prisma: {
    mappingSet: { findFirst: jest.Mock };
    fieldMapping: {
      aggregate: jest.Mock;
      create: jest.Mock;
      findFirst: jest.Mock;
      findMany: jest.Mock;
      update: jest.Mock;
      updateMany: jest.Mock;
      delete: jest.Mock;
    };
    $transaction: jest.Mock;
  };
  let service: FieldMappingService;

  beforeEach(() => {
    prisma = {
      // Only ms-own belongs to the caller's tenant
      mappingSet: {
        findFirst: jest.fn(
          ({ where }: { where: { id: string; tenantId: string } }) =>
            Promise.resolve(
              where.id === 'ms-own' && where.tenantId === TENANT
                ? { id: where.id }
                : null,
            ),
        ),
      },
      fieldMapping: {
        aggregate: jest.fn().mockResolvedValue({ _max: { position: 4 } }),
        create: jest.fn().mockResolvedValue({ id: 'fm1' }),
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn().mockResolvedValue({ id: 'fm1' }),
        updateMany: jest.fn(),
        delete: jest.fn(),
      },
      $transaction: jest.fn(),
    };
    service = new FieldMappingService(prisma as unknown as PrismaService);
  });

  const createDto = (mappingSetId: string) =>
    ({
      mappingSetId,
      internalField: 'name',
      externalField: 'title',
      transformer: 'string',
    }) as CreateFieldMappingDto;

  it("does not create a mapping in another tenant's mapping set", async () => {
    await expect(
      service.create(TENANT, createDto('ms-foreign')),
    ).rejects.toThrow(NotFoundException);
    expect(prisma.fieldMapping.create).not.toHaveBeenCalled();
  });

  it('appends a new mapping after the last position', async () => {
    await service.create(TENANT, createDto('ms-own'));
    expect(prisma.fieldMapping.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ position: 5 }) as unknown,
      }),
    );
  });

  it('looks a mapping up through its mapping set tenant', async () => {
    await expect(service.findOne(TENANT, 'fm1')).rejects.toThrow(
      NotFoundException,
    );
    expect(prisma.fieldMapping.findFirst).toHaveBeenCalledWith({
      where: { id: 'fm1', mappingSet: { tenantId: TENANT } },
      include: { mappingSet: true },
    });
  });

  it.each([
    [
      'update',
      () => service.update(TENANT, 'fm1', {} as UpdateFieldMappingDto),
    ],
    ['delete', () => service.delete(TENANT, 'fm1')],
  ])('does not %s a mapping the tenant does not own', async (_, run) => {
    await expect(run()).rejects.toThrow(NotFoundException);
    expect(prisma.fieldMapping.update).not.toHaveBeenCalled();
    expect(prisma.fieldMapping.delete).not.toHaveBeenCalled();
  });

  it('stores JsonNull when config is cleared', async () => {
    prisma.fieldMapping.findFirst.mockResolvedValue({ id: 'fm1' });
    await service.update(TENANT, 'fm1', {
      config: null,
    } as UpdateFieldMappingDto);
    expect(prisma.fieldMapping.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { config: Prisma.JsonNull } }),
    );
  });

  it("does not reorder another tenant's mapping set", async () => {
    await expect(
      service.reorder(TENANT, 'ms-foreign', ['fm1']),
    ).rejects.toThrow(NotFoundException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
