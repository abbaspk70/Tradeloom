import { BadRequestException, ConflictException } from '@nestjs/common';
import type { PrismaService } from '@app/shared';
import type { TradeInPriceService } from '../trade-in-price.service';
import { TradeInDraftService } from './trade-in-draft.service';

const T = 't1';
const SEEN = '2026-12-09T10:00:00.000Z';
const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const APPLE = id(1);
const IPHONE_15 = id(2);
const IPHONE_14 = id(3);
const OTHER_TENANTS = id(9);
const GB128 = id(20);
const GB256 = id(21);

const entities = [
  { id: APPLE, name: 'Apple', parentId: null, tenantId: T },
  { id: IPHONE_15, name: 'iPhone 15', parentId: APPLE, tenantId: T },
  { id: IPHONE_14, name: 'iPhone 14', parentId: APPLE, tenantId: T },
  { id: OTHER_TENANTS, name: 'Other', parentId: null, tenantId: 't2' },
];

type DraftRow = {
  id: string;
  position: number;
  action: string;
  targetId: string;
  before: unknown;
  payload: unknown;
  status: string;
  error: string | null;
  warnings: string[];
  appliedAt: Date | null;
  changeSetId: string;
  tenantId: string;
};

/** An in-memory tenant: iPhone 15 priced 128 GB 3000 / 256 GB 3500, iPhone 14 none */
function setup() {
  let prices = [
    { entityId: IPHONE_15, attributeValueId: GB128, price: 3000, tenantId: T },
    { entityId: IPHONE_15, attributeValueId: GB256, price: 3500, tenantId: T },
  ];
  const sets: {
    id: string;
    status: string;
    updatedAt: Date;
    tenantId: string;
  }[] = [];
  let drafts: DraftRow[] = [];

  const prisma = {
    entity: {
      findMany: jest.fn(
        ({ where }: { where: { tenantId: string; id: { in: string[] } } }) =>
          Promise.resolve(
            entities.filter(
              (row) =>
                row.tenantId === where.tenantId && where.id.in.includes(row.id),
            ),
          ),
      ),
    },
    tradeInBasePrice: {
      findMany: jest.fn(
        ({
          where,
        }: {
          where: { tenantId: string; entityId: { in: string[] } };
        }) =>
          Promise.resolve(
            prices.filter(
              (row) =>
                row.tenantId === where.tenantId &&
                where.entityId.in.includes(row.entityId),
            ),
          ),
      ),
    },
    tradeInChangeSet: {
      create: jest.fn(({ data }: { data: { tenantId: string } }) => {
        const set = {
          id: `set${sets.length + 1}`,
          status: 'pending',
          updatedAt: new Date(SEEN),
          tenantId: data.tenantId,
        };
        sets.push(set);
        return Promise.resolve(set);
      }),
      update: jest.fn(
        ({ where, data }: { where: { id: string }; data: object }) => {
          const set = sets.find((row) => row.id === where.id)!;
          Object.assign(set, data);
          return Promise.resolve(set);
        },
      ),
      updateMany: jest.fn(
        ({
          where,
          data,
        }: {
          where: {
            id: string;
            tenantId: string;
            status: string;
            updatedAt?: Date;
          };
          data: object;
        }) => {
          const matching = sets.filter(
            (row) =>
              row.id === where.id &&
              row.tenantId === where.tenantId &&
              row.status === where.status &&
              (!where.updatedAt ||
                row.updatedAt.getTime() === where.updatedAt.getTime()),
          );
          matching.forEach((row) => Object.assign(row, data));
          return Promise.resolve({ count: matching.length });
        },
      ),
      findFirst: jest.fn(
        ({ where }: { where: { id: string; tenantId: string } }) => {
          const set = sets.find(
            (row) => row.id === where.id && row.tenantId === where.tenantId,
          );
          return Promise.resolve(
            set && {
              ...set,
              drafts: drafts.filter((row) => row.changeSetId === set.id),
            },
          );
        },
      ),
    },
    tradeInDraft: {
      findMany: jest.fn(
        ({ where }: { where: { changeSetId: string; status?: string } }) =>
          Promise.resolve(
            drafts.filter(
              (row) =>
                row.changeSetId === where.changeSetId &&
                (!where.status || row.status === where.status),
            ),
          ),
      ),
      createMany: jest.fn(({ data }: { data: Partial<DraftRow>[] }) => {
        drafts = [
          ...drafts,
          ...data.map((row, index) => ({
            id: `draft${drafts.length + index + 1}`,
            status: 'pending',
            error: null,
            appliedAt: null,
            ...row,
          })),
        ] as DraftRow[];
        return Promise.resolve({ count: data.length });
      }),
      update: jest.fn(
        ({ where, data }: { where: { id: string }; data: object }) => {
          Object.assign(
            drafts.find((row) => row.id === where.id)!,
            data,
          );
          return Promise.resolve({});
        },
      ),
      updateMany: jest.fn(
        ({
          where,
          data,
        }: {
          where: { id: { in: string[] } };
          data: object;
        }) => {
          drafts
            .filter((row) => where.id.in.includes(row.id))
            .forEach((row) => Object.assign(row, data));
          return Promise.resolve({ count: 0 });
        },
      ),
    },
    $transaction: jest.fn((run: (tx: unknown) => Promise<unknown>) =>
      run(prisma),
    ),
  };
  const priceService = {
    storageValues: jest.fn().mockResolvedValue({
      name: 'Storage',
      values: [
        { id: GB256, value: '256-gb', label: '256 GB' },
        { id: GB128, value: '128-gb', label: '128 GB' },
      ],
    }),
    problems: jest.fn(
      (_tenantId: string, entity: { name: string }, list: unknown[]) =>
        Promise.resolve(
          list.length > 2 ? [`${entity.name} has no such size`] : [],
        ),
    ),
    save: jest.fn(),
  };
  const service = new TradeInDraftService(
    prisma as PrismaService,
    priceService as unknown as TradeInPriceService,
  );
  return {
    service,
    priceService,
    sets,
    drafts: () => drafts,
    setPrices: (next: typeof prices) => {
      prices = next;
    },
  };
}

const drafter = { userId: 'u1', apiTokenId: 'k1' };
const lower = {
  action: 'setTradeInPrices' as const,
  entityId: IPHONE_15,
  prices: [
    { attributeValueId: GB128, price: 2700 },
    { attributeValueId: GB256, price: 3200 },
  ],
};

describe('TradeInDraftService', () => {
  it('stores the device’s prices now with the draft, and shows old → new by name', async () => {
    const { service } = setup();
    const set = await service.create(T, drafter, {
      title: 'Lower iPhone 15',
      summary: '-10% as asked',
      drafts: [lower],
    });
    expect(set.drafts[0].before).toEqual([
      { attributeValueId: GB128, price: 3000 },
      { attributeValueId: GB256, price: 3500 },
    ]);
    expect(set.drafts[0].warnings).toEqual([]);
    expect(set.drafts[0].view).toEqual({
      entityName: 'iPhone 15',
      parentPath: ['Apple'],
      attributeName: 'Storage',
      rows: [
        { size: '256 GB', before: 3500, after: 3200 },
        { size: '128 GB', before: 3000, after: 2700 },
      ],
      changedSince: false,
    });
  });

  it('refuses the whole request for another tenant’s device, a device twice or a list the save refuses', async () => {
    const { service, drafts } = setup();
    const attempt = service.create(T, drafter, {
      title: 'Prices',
      summary: 'x',
      drafts: [
        { ...lower, entityId: OTHER_TENANTS },
        lower,
        lower,
        {
          action: 'setTradeInPrices',
          entityId: IPHONE_14,
          prices: [
            { attributeValueId: GB128, price: 1 },
            { attributeValueId: GB256, price: 2 },
            { attributeValueId: id(22), price: 3 },
          ],
        },
      ],
    });
    await expect(attempt).rejects.toBeInstanceOf(BadRequestException);
    await attempt.catch((error: BadRequestException) =>
      expect(error.getResponse()).toMatchObject({
        message: [
          `drafts[0]: entity ${OTHER_TENANTS} not found`,
          'drafts[2]: iPhone 15 is drafted twice',
          'drafts[3]: iPhone 14 has no such size',
        ],
      }),
    );
    expect(drafts()).toHaveLength(0);
  });

  it('approves through the Trade-in screen’s save', async () => {
    const { service, priceService } = setup();
    const set = await service.create(T, drafter, {
      title: 'Lower iPhone 15',
      summary: 'x',
      drafts: [lower],
    });
    const done = await service.approve(T, set.id, 'admin', {
      excludeDraftIds: [],
      seenUpdatedAt: SEEN,
    });
    expect(priceService.save).toHaveBeenCalledWith(T, IPHONE_15, {
      prices: lower.prices,
    });
    expect(done.status).toBe('applied');
    expect(done.drafts[0].status).toBe('applied');
  });

  it('skips a device whose prices changed after drafting as stale', async () => {
    const { service, priceService, setPrices } = setup();
    const set = await service.create(T, drafter, {
      title: 'Lower iPhone 15',
      summary: 'x',
      drafts: [lower],
    });
    setPrices([
      {
        entityId: IPHONE_15,
        attributeValueId: GB128,
        price: 2900,
        tenantId: T,
      },
      {
        entityId: IPHONE_15,
        attributeValueId: GB256,
        price: 3500,
        tenantId: T,
      },
    ]);
    expect((await service.findOne(T, set.id)).drafts[0].view.changedSince).toBe(
      true,
    );
    const done = await service.approve(T, set.id, 'admin', {
      excludeDraftIds: [],
      seenUpdatedAt: SEEN,
    });
    expect(priceService.save).not.toHaveBeenCalled();
    expect(done.drafts[0].status).toBe('stale');
    expect(done.status).toBe('applied');
  });

  it('never saves a draft the approver left out, and refuses a set changed since it was opened', async () => {
    const { service, priceService, drafts } = setup();
    const set = await service.create(T, drafter, {
      title: 'Lower iPhone 15',
      summary: 'x',
      drafts: [lower],
    });
    await expect(
      service.approve(T, set.id, 'admin', {
        excludeDraftIds: [],
        seenUpdatedAt: '2026-12-09T09:00:00.000Z',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    await service.approve(T, set.id, 'admin', {
      excludeDraftIds: [drafts()[0].id],
      seenUpdatedAt: SEEN,
    });
    expect(priceService.save).not.toHaveBeenCalled();
    expect(drafts()[0].status).toBe('excluded');
  });

  it('replaces a device’s draft in a pending set instead of adding a second', async () => {
    const { service, drafts } = setup();
    const set = await service.create(T, drafter, {
      title: 'Lower iPhone 15',
      summary: 'x',
      drafts: [lower],
    });
    await service.create(T, drafter, {
      changeSetId: set.id,
      drafts: [
        { ...lower, prices: [{ attributeValueId: GB128, price: 2800 }] },
      ],
    });
    expect(drafts()).toHaveLength(1);
    expect(drafts()[0].warnings).toEqual(['Removes the price for 256 GB']);
  });
});
