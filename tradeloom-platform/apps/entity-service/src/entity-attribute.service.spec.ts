import {
  PrismaService,
  UpdateAttributeValueSchema,
  UpdateEntityAttributeSchema,
} from '@app/shared';
import { EntityAttributeService } from './entity-attribute.service';
import type { EntityEvents } from './entity-events';

const TENANT = '11111111-1111-4111-8111-111111111111';
const ATTRIBUTE = 'attr-own';

describe('EntityAttributeService', () => {
  let prisma: {
    entityAttribute: { findFirst: jest.Mock; update: jest.Mock };
    attributeValue: {
      updateMany: jest.Mock;
      findMany: jest.Mock;
      findFirst: jest.Mock;
      update: jest.Mock;
    };
    $transaction: jest.Mock;
  };
  let service: EntityAttributeService;
  let events: { snapshots: jest.Mock; publishChanged: jest.Mock };
  const before = new Map([['e1', { name: 'iPhone 15' }]]);

  beforeEach(() => {
    prisma = {
      entityAttribute: {
        // The owned attribute by id; no other attribute has the new key
        findFirst: jest.fn(({ where }: { where: { NOT?: unknown } }) =>
          Promise.resolve(
            where.NOT ? null : { id: ATTRIBUTE, key: 'color', values: [] },
          ),
        ),
        update: jest.fn(),
      },
      attributeValue: {
        updateMany: jest.fn((args: unknown) => args),
        findMany: jest.fn().mockResolvedValue([]),
        // The value by id; no other value of the attribute has the new value
        findFirst: jest.fn(({ where }: { where: { NOT?: unknown } }) =>
          Promise.resolve(
            where.NOT ? null : { id: 'v1', label: 'Black', position: 1 },
          ),
        ),
        update: jest.fn(),
      },
      $transaction: jest.fn().mockResolvedValue([]),
    };
    events = {
      snapshots: jest.fn().mockResolvedValue(before),
      publishChanged: jest.fn(),
    };
    service = new EntityAttributeService(
      prisma as unknown as PrismaService,
      events as unknown as EntityEvents,
    );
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

  it('republishes the devices of an attribute whose key changes', async () => {
    await service.updateAttribute(
      TENANT,
      ATTRIBUTE,
      UpdateEntityAttributeSchema.parse({ key: 'colour' }),
    );
    expect(events.snapshots).toHaveBeenCalledWith(TENANT, {
      attributeValues: { some: { attributeValue: { attributeId: ATTRIBUTE } } },
    });
    expect(events.publishChanged).toHaveBeenCalledWith(TENANT, before);
  });

  it('republishes nothing when only the attribute’s name changes', async () => {
    await service.updateAttribute(
      TENANT,
      ATTRIBUTE,
      UpdateEntityAttributeSchema.parse({ name: 'Colour' }),
    );
    expect(events.snapshots).not.toHaveBeenCalled();
    expect(events.publishChanged).toHaveBeenCalledWith(TENANT, new Map());
  });

  it('republishes the devices of a value whose label changes, not of a value edit they do not show', async () => {
    await service.updateValue(
      TENANT,
      ATTRIBUTE,
      'v1',
      UpdateAttributeValueSchema.parse({ label: 'Svart' }),
    );
    expect(events.snapshots).toHaveBeenCalledWith(TENANT, {
      attributeValues: { some: { attributeValueId: 'v1' } },
    });

    events.snapshots.mockClear();
    await service.updateValue(
      TENANT,
      ATTRIBUTE,
      'v1',
      UpdateAttributeValueSchema.parse({ value: 'svart' }),
    );
    expect(events.snapshots).not.toHaveBeenCalled();
  });

  it('republishes the devices of a deleted value, read before the delete', async () => {
    Object.assign(prisma.attributeValue, {
      delete: jest.fn(() => {
        expect(events.snapshots).toHaveBeenCalled();
        expect(events.publishChanged).not.toHaveBeenCalled();
      }),
    });
    await service.deleteValue(TENANT, ATTRIBUTE, 'v1');
    expect(events.publishChanged).toHaveBeenCalledWith(TENANT, before);
  });
});
