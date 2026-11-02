import { PrismaService } from '@app/shared';
import { EntityAttributeService } from './entity-attribute.service';

const TENANT = '11111111-1111-4111-8111-111111111111';
const ATTRIBUTE = 'attr-own';

describe('EntityAttributeService', () => {
  let prisma: {
    entityAttribute: { findFirst: jest.Mock };
    attributeValue: { updateMany: jest.Mock; findMany: jest.Mock };
    $transaction: jest.Mock;
  };
  let service: EntityAttributeService;

  beforeEach(() => {
    prisma = {
      entityAttribute: {
        findFirst: jest.fn().mockResolvedValue({ id: ATTRIBUTE, values: [] }),
      },
      attributeValue: {
        updateMany: jest.fn((args: unknown) => args),
        findMany: jest.fn().mockResolvedValue([]),
      },
      $transaction: jest.fn().mockResolvedValue([]),
    };
    service = new EntityAttributeService(prisma as unknown as PrismaService);
  });

  it('reorders only values of the attribute in the caller’s tenant', async () => {
    await service.reorderValues(TENANT, ATTRIBUTE, ['v-a', 'v-foreign']);

    expect(prisma.attributeValue.updateMany.mock.calls).toEqual([
      [
        {
          where: { id: 'v-a', attributeId: ATTRIBUTE, tenantId: TENANT },
          data: { position: 1 },
        },
      ],
      [
        {
          where: { id: 'v-foreign', attributeId: ATTRIBUTE, tenantId: TENANT },
          data: { position: 0 },
        },
      ],
    ]);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });
});
