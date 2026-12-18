import { BadRequestException, ConflictException } from '@nestjs/common';
import { CreateTradeInDraftsSchema } from '@app/shared';
import type { PrismaService, TradeInOwnTexts } from '@app/shared';
import type { TradeInPriceService } from '../trade-in-price.service';
import type { TradeInPageService } from '../trade-in-page.service';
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
  let ownTexts: (TradeInOwnTexts & { entityId: string; tenantId: string })[] = [
    {
      entityId: IPHONE_15,
      tenantId: T,
      description: null,
      seoTitle: 'Sälj din {entity_name}',
      seoDescription: null,
    },
  ];
  let templates = {
    descriptionTemplate: '<p>Sälj din {entity_name}</p>' as string | null,
    seoTitleTemplate: 'Sälj {entity_name}',
    seoDescriptionTemplate: null as string | null,
    faq: [
      // Keys in the order Postgres returns them (jsonb sorts them)
      { answer: 'Till ditt konto.', question: 'Hur får jag betalt?' },
      { answer: 'Med fraktsedel.', question: 'Hur skickar jag?' },
    ],
  };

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
          distinct,
        }: {
          where: { tenantId: string; entityId?: { in: string[] } };
          distinct?: string[];
        }) => {
          const rows = prices.filter(
            (row) =>
              row.tenantId === where.tenantId &&
              (!where.entityId || where.entityId.in.includes(row.entityId)),
          );
          // distinct: ['entityId'] (the priced devices)
          return Promise.resolve(
            distinct
              ? rows.filter(
                  (row, index) =>
                    rows.findIndex(
                      (other) => other.entityId === row.entityId,
                    ) === index,
                )
              : rows,
          );
        },
      ),
    },
    tradeInPageText: {
      findMany: jest.fn(
        ({
          where,
        }: {
          where: { tenantId: string; entityId: { in: string[] } };
        }) =>
          Promise.resolve(
            ownTexts
              .filter(
                (row) =>
                  row.tenantId === where.tenantId &&
                  where.entityId.in.includes(row.entityId),
              )
              .map((row) => ({
                entityId: row.entityId,
                description: row.description,
                seoTitle: row.seoTitle,
                seoDescription: row.seoDescription,
              })),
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
  const pageService = {
    getTemplates: jest.fn(() => Promise.resolve(templates)),
    savePage: jest.fn(),
    saveTemplates: jest.fn(),
  };
  const service = new TradeInDraftService(
    prisma as PrismaService,
    priceService as unknown as TradeInPriceService,
    pageService as unknown as TradeInPageService,
  );
  return {
    service,
    priceService,
    pageService,
    setOwnTexts: (next: typeof ownTexts) => {
      ownTexts = next;
    },
    setTemplates: (next: typeof templates) => {
      templates = next;
    },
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
      texts: [],
      faq: null,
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

  describe('page texts', () => {
    const ownText = {
      action: 'setTradeInPageText' as const,
      entityId: IPHONE_15,
      description:
        '<p>Vi köper din {entity_name} för upp till {max_price}.</p>',
      seoTitle: null,
    };

    it('stores the device’s own texts now, shows the drafted ones now → new, beside its price draft', async () => {
      const { service, drafts } = setup();
      const set = await service.create(T, drafter, {
        title: 'iPhone 15 trade-in',
        summary: 'Own text as asked',
        drafts: [lower, ownText],
      });
      expect(drafts()).toHaveLength(2);
      expect(drafts()[1]).toMatchObject({
        action: 'setTradeInPageText',
        targetId: IPHONE_15,
      });
      const draft = set.drafts[1];
      expect(draft.before).toEqual({
        description: null,
        seoTitle: 'Sälj din {entity_name}',
        seoDescription: null,
      });
      expect(draft.view).toEqual({
        entityName: 'iPhone 15',
        parentPath: ['Apple'],
        attributeName: null,
        rows: [],
        texts: [
          { field: 'description', before: null, after: ownText.description },
          { field: 'seoTitle', before: 'Sälj din {entity_name}', after: null },
        ],
        faq: null,
        changedSince: false,
      });
      expect(draft.warnings).toEqual([
        "seoTitle: the device's own text removed, the template applies",
      ]);
    });

    it('warns about an unpriced device, an unknown placeholder and an unchanged text', async () => {
      const { service } = setup();
      const set = await service.create(T, drafter, {
        title: 'iPhone 14',
        summary: 'x',
        drafts: [
          {
            action: 'setTradeInPageText',
            entityId: IPHONE_14,
            seoTitle: 'Sälj {entity_name} i {city}',
            seoDescription: '  ',
          },
        ],
      });
      expect(set.drafts[0].warnings).toEqual([
        'seoTitle: unknown placeholder {city} (shown as written)',
        'seoDescription unchanged',
        'The device has no trade-in price: its page reaches the store only once it has one',
      ]);
    });

    it('approves through the page save, keeping the texts it leaves out, or skips it as stale', async () => {
      const { service, pageService, setOwnTexts } = setup();
      const set = await service.create(T, drafter, {
        title: 'iPhone 15 text',
        summary: 'x',
        drafts: [{ ...ownText, seoTitle: undefined }],
      });
      await service.approve(T, set.id, 'admin', {
        excludeDraftIds: [],
        seenUpdatedAt: SEEN,
      });
      expect(pageService.savePage).toHaveBeenCalledWith(T, IPHONE_15, {
        description: ownText.description,
        seoTitle: 'Sälj din {entity_name}',
        seoDescription: null,
      });

      const second = await service.create(T, drafter, {
        title: 'iPhone 15 text again',
        summary: 'x',
        drafts: [ownText],
      });
      setOwnTexts([
        {
          entityId: IPHONE_15,
          tenantId: T,
          description: '<p>Edited on the screen</p>',
          seoTitle: 'Sälj din {entity_name}',
          seoDescription: null,
        },
      ]);
      const done = await service.approve(T, second.id, 'admin', {
        excludeDraftIds: [],
        seenUpdatedAt: SEEN,
      });
      expect(pageService.savePage).toHaveBeenCalledTimes(1);
      expect(done.drafts[0].status).toBe('stale');
    });

    it('drafts the shared templates and FAQ with their warnings, and saves only the fields given', async () => {
      const { service, pageService, drafts } = setup();
      const faq = [
        { question: 'Hur får jag betalt?', answer: 'Inom 2 dagar.' },
        {
          question: 'Hur gammal får {entity_name} vara?',
          answer: 'Alla åldrar.',
        },
      ];
      const set = await service.create(T, drafter, {
        title: 'Trade-in FAQ',
        summary: 'x',
        drafts: [{ action: 'setTradeInPageTemplates', faq }],
      });
      expect(drafts()[0].targetId).toBe('templates');
      expect(set.drafts[0].view).toMatchObject({
        entityName: 'All trade-in pages',
        texts: [],
        faq: { after: faq },
      });
      expect(set.drafts[0].warnings).toEqual([
        'Changes the trade-in page of every device without its own text (1 priced device)',
        'faq: 1 question removed ("Hur skickar jag?")',
      ]);
      await service.approve(T, set.id, 'admin', {
        excludeDraftIds: [],
        seenUpdatedAt: SEEN,
      });
      expect(pageService.saveTemplates).toHaveBeenCalledWith(T, {
        descriptionTemplate: undefined,
        seoTitleTemplate: undefined,
        seoDescriptionTemplate: undefined,
        faq,
      });
    });

    it('skips a templates draft whose fields changed since, but not for a field it leaves alone', async () => {
      const { service, pageService, setTemplates } = setup();
      const set = await service.create(T, drafter, {
        title: 'SEO title',
        summary: 'x',
        drafts: [
          {
            action: 'setTradeInPageTemplates',
            seoTitleTemplate: 'Sälj {entity_name} snabbt',
          },
        ],
      });
      setTemplates({
        descriptionTemplate: '<p>Changed on the screen</p>',
        seoTitleTemplate: 'Sälj {entity_name}',
        seoDescriptionTemplate: null,
        faq: [],
      });
      const first = await service.approve(T, set.id, 'admin', {
        excludeDraftIds: [],
        seenUpdatedAt: SEEN,
      });
      expect(first.drafts[0].status).toBe('applied');

      const second = await service.create(T, drafter, {
        title: 'SEO title again',
        summary: 'x',
        drafts: [
          {
            action: 'setTradeInPageTemplates',
            seoTitleTemplate: 'Sälj {entity_name} idag',
          },
        ],
      });
      setTemplates({
        descriptionTemplate: null,
        seoTitleTemplate: 'Edited',
        seoDescriptionTemplate: null,
        faq: [],
      });
      const done = await service.approve(T, second.id, 'admin', {
        excludeDraftIds: [],
        seenUpdatedAt: SEEN,
      });
      expect(done.drafts[0].status).toBe('stale');
      expect(pageService.saveTemplates).toHaveBeenCalledTimes(1);
    });

    it('refuses a text draft that changes nothing', () => {
      const parsed = CreateTradeInDraftsSchema.safeParse({
        title: 'x',
        summary: 'x',
        drafts: [{ action: 'setTradeInPageText', entityId: IPHONE_15 }],
      });
      expect(parsed.success).toBe(false);
    });
  });
});
