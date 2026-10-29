import { NotFoundException } from '@nestjs/common';
import { PrismaService } from '@app/shared';
import { EntityAttributeValueService } from './entity-attribute-value.service';

const TENANT = '11111111-1111-4111-8111-111111111111';
const ENTITY = 'e1';

describe('EntityAttributeValueService', () => {
  let prisma: {
    entity: { findFirst: jest.Mock };
    attributeValue: { findMany: jest.Mock };
    entityAttributeValue: {
      findUnique: jest.Mock;
      findMany: jest.Mock;
      create: jest.Mock;
      deleteMany: jest.Mock;
    };
    $transaction: jest.Mock;
  };
  let service: EntityAttributeValueService;

  beforeEach(() => {
    prisma = {
      entity: { findFirst: jest.fn().mockResolvedValue({ id: ENTITY }) },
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
        deleteMany: jest.fn(),
      },
      $transaction: jest.fn(),
    };
    prisma.$transaction.mockImplementation(
      (fn: (tx: typeof prisma) => Promise<unknown>) => fn(prisma),
    );
    service = new EntityAttributeValueService(
      prisma as unknown as PrismaService,
    );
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
});
