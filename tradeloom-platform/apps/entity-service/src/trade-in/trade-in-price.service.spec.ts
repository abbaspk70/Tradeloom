import { EventBusService, PrismaService } from '@app/shared';
import { TradeInPriceService } from './trade-in-price.service';

const TENANT = '11111111-1111-4111-8111-111111111111';
const IPHONE = '22222222-2222-4222-8222-222222222222';
const GB128 = '33333333-3333-4333-8333-333333333333';
const GB256 = '44444444-4444-4444-8444-444444444444';
const OTHER_VALUE = '55555555-5555-4555-8555-555555555555';

describe('TradeInPriceService', () => {
  let prisma: {
    entity: { findFirst: jest.Mock; findMany: jest.Mock };
    entityAttribute: { findFirst: jest.Mock };
    tradeInBasePrice: Record<string, jest.Mock>;
    $transaction: jest.Mock;
  };
  let tx: { tradeInBasePrice: Record<string, jest.Mock> };
  let service: TradeInPriceService;
  let eventBus: { resyncTradeIns: jest.Mock };

  beforeEach(() => {
    tx = {
      tradeInBasePrice: { deleteMany: jest.fn(), createMany: jest.fn() },
    };
    prisma = {
      entity: {
        findFirst: jest.fn().mockResolvedValue({ id: IPHONE }),
        findMany: jest
          .fn()
          .mockResolvedValue([
            { id: IPHONE, name: 'iPhone 15', slug: 'iphone-15' },
          ]),
      },
      entityAttribute: {
        findFirst: jest.fn().mockResolvedValue({
          name: 'Storage',
          values: [
            { id: GB128, value: '128', label: '128 GB' },
            { id: GB256, value: '256', label: '256 GB' },
          ],
        }),
      },
      tradeInBasePrice: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        create: jest.fn(),
      },
      $transaction: jest.fn((arg: unknown) =>
        typeof arg === 'function'
          ? (arg as (client: unknown) => Promise<unknown>)(tx)
          : Promise.all(arg as Promise<unknown>[]),
      ),
    };
    eventBus = { resyncTradeIns: jest.fn() };
    service = new TradeInPriceService(
      prisma as unknown as PrismaService,
      eventBus as unknown as EventBusService,
    );
  });

  describe('save', () => {
    it('replaces the entity’s prices, scoped to the tenant', async () => {
      await service.save(TENANT, IPHONE, {
        prices: [
          { attributeValueId: GB128, price: 4200 },
          { attributeValueId: GB256, price: 4800 },
        ],
      });
      expect(prisma.entity.findFirst).toHaveBeenCalledWith({
        where: { id: IPHONE, tenantId: TENANT },
        select: { id: true },
      });
      expect(tx.tradeInBasePrice.deleteMany).toHaveBeenCalledWith({
        where: { tenantId: TENANT, entityId: IPHONE },
      });
      expect(tx.tradeInBasePrice.createMany).toHaveBeenCalledWith({
        data: [
          {
            tenantId: TENANT,
            entityId: IPHONE,
            attributeValueId: GB128,
            price: 4200,
          },
          {
            tenantId: TENANT,
            entityId: IPHONE,
            attributeValueId: GB256,
            price: 4800,
          },
        ],
      });
    });

    it('refuses a size of another attribute, a size twice, or mixing no size with sizes', async () => {
      const save = (
        prices: { attributeValueId: string | null; price: number }[],
      ) => service.save(TENANT, IPHONE, { prices });
      await expect(
        save([{ attributeValueId: OTHER_VALUE, price: 1 }]),
      ).rejects.toThrow('not a value of "Storage"');
      await expect(
        save([
          { attributeValueId: GB128, price: 1 },
          { attributeValueId: GB128, price: 2 },
        ]),
      ).rejects.toThrow('listed twice');
      await expect(
        save([
          { attributeValueId: null, price: 1 },
          { attributeValueId: GB128, price: 2 },
        ]),
      ).rejects.toThrow('must be the only one');
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('refuses sizes when no attribute is marked for trade-in', async () => {
      prisma.entityAttribute.findFirst.mockResolvedValue(null);
      await expect(
        service.save(TENANT, IPHONE, {
          prices: [{ attributeValueId: GB128, price: 1 }],
        }),
      ).rejects.toThrow('no attribute is marked');
    });
  });

  describe('import', () => {
    it('saves rows by entity and size value or label, removes on an empty price', async () => {
      const result = await service.import(TENANT, {
        rows: [
          { entity: 'iphone-15', storage: '128 GB', price: 4200 },
          { entity: 'iPhone 15', storage: '256', price: 4800 },
          { entity: 'iphone-15', storage: '128', price: null },
        ],
      });
      expect(result).toEqual({ saved: 2, removed: 1, errors: [] });
      expect(prisma.tradeInBasePrice.create).toHaveBeenCalledWith({
        data: {
          tenantId: TENANT,
          entityId: IPHONE,
          attributeValueId: GB128,
          price: 4200,
        },
      });
      expect(prisma.tradeInBasePrice.deleteMany).toHaveBeenCalledWith({
        where: { tenantId: TENANT, entityId: IPHONE, attributeValueId: GB128 },
      });
      // The device's store entry follows, once
      expect(eventBus.resyncTradeIns).toHaveBeenCalledWith(
        TENANT,
        [IPHONE],
        'trade_in_prices:import',
      );
    });

    it('reports each bad row and keeps the good ones', async () => {
      const result = await service.import(TENANT, {
        rows: [
          { entity: 'iphone-99', storage: '', price: 1 },
          { entity: 'iphone-15', storage: '2 TB', price: 1 },
          { entity: 'iphone-15', storage: '', price: 3000 },
          // The device now has one price without size
          { entity: 'iphone-15', storage: '128', price: 4200 },
        ],
      });
      expect(result.saved).toBe(1);
      expect(result.errors).toEqual([
        { row: 1, error: 'Entity "iphone-99" not found' },
        { row: 2, error: '"2 TB" is not a value of "Storage"' },
        {
          row: 4,
          error: 'iPhone 15 has one price without size; clear it first',
        },
      ]);
    });
  });
});
