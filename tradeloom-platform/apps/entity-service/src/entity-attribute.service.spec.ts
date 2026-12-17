import {
  EventBusService,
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
    entityAttribute: {
      findFirst: jest.Mock;
      update: jest.Mock;
      updateMany: jest.Mock;
    };
    tradeInBasePrice: { count: jest.Mock; findMany: jest.Mock };
    attributeValue: {
      updateMany: jest.Mock;
      findMany: jest.Mock;
      findFirst: jest.Mock;
      update: jest.Mock;
    };
    $transaction: jest.Mock;
    entityAttributeValue: { groupBy: jest.Mock };
    entity: { findMany: jest.Mock };
  };
  let service: EntityAttributeService;
  let events: { snapshots: jest.Mock; publishChanged: jest.Mock };
  let eventBus: { resyncTradeIns: jest.Mock };
  // Without the undefined fields, as Prisma leaves them unchanged
  const written = (data: Record<string, unknown>) =>
    Object.fromEntries(
      Object.entries(data).filter(([, value]) => value !== undefined),
    );
  const before = new Map([['e1', { name: 'iPhone 15' }]]);

  beforeEach(() => {
    prisma = {
      entityAttribute: {
        // The owned attribute by id; no other attribute has the new key
        findFirst: jest.fn(({ where }: { where: { NOT?: unknown } }) =>
          Promise.resolve(
            where.NOT
              ? null
              : { id: ATTRIBUTE, key: 'color', name: 'Färg', values: [] },
          ),
        ),
        update: jest.fn(({ data }: { data: Record<string, unknown> }) =>
          Promise.resolve({ id: ATTRIBUTE, key: 'color', ...written(data) }),
        ),
        updateMany: jest.fn(),
      },
      tradeInBasePrice: {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([{ entityId: 'e1' }]),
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
        update: jest.fn(({ data }: { data: Record<string, unknown> }) =>
          Promise.resolve({
            id: 'v1',
            label: 'Black',
            position: 1,
            ...written(data),
          }),
        ),
      },
      $transaction: jest.fn().mockResolvedValue([]),
      entityAttributeValue: { groupBy: jest.fn().mockResolvedValue([]) },
      entity: { findMany: jest.fn().mockResolvedValue([]) },
    };
    events = {
      snapshots: jest.fn().mockResolvedValue(before),
      publishChanged: jest.fn(),
    };
    eventBus = { resyncTradeIns: jest.fn() };
    service = new EntityAttributeService(
      prisma as unknown as PrismaService,
      events as unknown as EntityEvents,
      eventBus as unknown as EventBusService,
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

  it('makes an attribute one-value only when no entity has several of its values', async () => {
    prisma.entityAttributeValue.groupBy.mockResolvedValue([
      { entityId: 'e1' },
      { entityId: 'e2' },
    ]);
    prisma.entity.findMany.mockResolvedValue([
      { name: 'iPhone 15' },
      { name: 'iPad Air' },
    ]);
    await expect(
      service.updateAttribute(
        TENANT,
        ATTRIBUTE,
        UpdateEntityAttributeSchema.parse({ singleValue: true }),
      ),
    ).rejects.toThrow(
      '2 entities have several values of "Färg" (e.g. iPhone 15, iPad Air)',
    );
    expect(prisma.entityAttributeValue.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId: TENANT, attributeValue: { attributeId: ATTRIBUTE } },
      }),
    );
    expect(prisma.entityAttribute.update).not.toHaveBeenCalled();

    prisma.entityAttributeValue.groupBy.mockResolvedValue([]);
    await service.updateAttribute(
      TENANT,
      ATTRIBUTE,
      UpdateEntityAttributeSchema.parse({ singleValue: true }),
    );
    expect(prisma.entityAttribute.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ singleValue: true }) as unknown,
      }),
    );
  });

  it('refuses a key an {attribute.<key>} placeholder cannot name', () => {
    expect(
      UpdateEntityAttributeSchema.safeParse({ key: 'Device-Category' }).success,
    ).toBe(false);
    expect(
      UpdateEntityAttributeSchema.safeParse({ key: 'device_category' }).success,
    ).toBe(true);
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
    // Not a trade-in attribute: no trade-in entry shows it
    expect(eventBus.resyncTradeIns).not.toHaveBeenCalled();
  });

  it('re-syncs every priced device’s trade-in entry when the storage attribute is renamed', async () => {
    prisma.entityAttribute.findFirst.mockResolvedValue({
      id: ATTRIBUTE,
      key: 'storage',
      name: 'Lagring',
      isTradeinKey: true,
      tradeInAsked: false,
      values: [],
    });
    await service.updateAttribute(
      TENANT,
      ATTRIBUTE,
      UpdateEntityAttributeSchema.parse({ name: 'Minne' }),
    );
    expect(eventBus.resyncTradeIns).toHaveBeenCalledWith(
      TENANT,
      ['e1'],
      `entity_attribute:${ATTRIBUTE}`,
    );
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

  describe('the trade-in attribute', () => {
    // The owned attribute by id; "Storage" (attr-storage) is the marked one
    beforeEach(() => {
      prisma.entityAttribute.findFirst.mockImplementation(
        ({ where }: { where: { isTradeinKey?: boolean; NOT?: unknown } }) =>
          Promise.resolve(
            where.isTradeinKey
              ? { id: 'attr-storage', name: 'Storage' }
              : where.NOT
                ? null
                : { id: ATTRIBUTE, key: 'color', values: [] },
          ),
      );
    });

    it('moves the mark from an attribute whose values have no prices', async () => {
      await service.updateAttribute(
        TENANT,
        ATTRIBUTE,
        UpdateEntityAttributeSchema.parse({ isTradeinKey: true }),
      );
      expect(prisma.entityAttribute.updateMany).toHaveBeenCalledWith({
        where: { tenantId: TENANT, id: 'attr-storage' },
        data: { isTradeinKey: false },
      });
    });

    it('refuses to move the mark while the marked attribute’s values have prices', async () => {
      prisma.tradeInBasePrice.count.mockResolvedValue(3);
      await expect(
        service.updateAttribute(
          TENANT,
          ATTRIBUTE,
          UpdateEntityAttributeSchema.parse({ isTradeinKey: true }),
        ),
      ).rejects.toThrow('"Storage" is the trade-in attribute');
      expect(prisma.tradeInBasePrice.count).toHaveBeenCalledWith({
        where: {
          tenantId: TENANT,
          attributeValue: { attributeId: 'attr-storage' },
        },
      });
      expect(prisma.entityAttribute.update).not.toHaveBeenCalled();
    });

    it('refuses deleting a value with trade-in prices', async () => {
      prisma.tradeInBasePrice.count.mockResolvedValue(2);
      Object.assign(prisma.attributeValue, { delete: jest.fn() });
      await expect(
        service.deleteValue(TENANT, ATTRIBUTE, 'v1'),
      ).rejects.toThrow('used by 2 trade-in prices');
    });
  });
});
