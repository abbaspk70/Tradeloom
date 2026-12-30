import { BadRequestException, ConflictException } from '@nestjs/common';
import { CreateChatDraftsSchema, draftMessage } from '@app/shared';
import type { PrismaService } from '@app/shared';
import { Prisma } from '@prisma/client';
import type { ChatQuestionService } from '../knowledge/chat-question.service';
import type { ChatSimpleServices } from '../knowledge/chat-simple-services';
import type { ChatWebPages } from '../knowledge/chat-web-pages';
import { ChatDraftService } from './chat-draft.service';

const T = 't1';
const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const DROP_IN = id(1);
const OTHER_TENANTS = id(2);
const SCREEN = id(10);
const SHIPPING_PAGE = id(20);
const SITE = 'https://shop.example';

/** Prisma.DbNull is stored as SQL null */
const stored = (value: unknown) => (value === Prisma.DbNull ? null : value);

type Row = Record<string, unknown> & { id: string; tenantId: string };
const scoped =
  <R extends Row>(rows: () => R[]) =>
  ({ where }: { where: Partial<R> }) =>
    Promise.resolve(
      rows().filter((row) =>
        Object.entries(where).every(
          ([key, value]) => typeof value === 'object' || row[key] === value,
        ),
      ),
    );

/** An in-memory shop: one question, one service; another shop's question */
function setup(features: string[] = ['chat']) {
  const questions: Row[] = [
    {
      id: DROP_IN,
      tenantId: T,
      question: 'Behöver jag boka tid?',
      answer: 'Nej, vi har drop-in.',
    },
    { id: OTHER_TENANTS, tenantId: 't2', question: 'Annat?', answer: 'Ja.' },
  ];
  const services: Row[] = [
    {
      id: SCREEN,
      tenantId: T,
      name: 'Skärmbyte',
      category: null,
      price: 1500,
      priceIsFrom: true,
      priceTo: null,
      duration: '1 h',
      description: null,
      link: null,
      bookingLink: null,
    },
  ];
  const webPages: Row[] = [
    {
      id: SHIPPING_PAGE,
      tenantId: T,
      url: `${SITE}/policies/shipping-policy`,
      included: true,
    },
  ];
  const sets: (Row & { status: string; updatedAt: Date })[] = [];
  let drafts: (Row & { position: number; status: string })[] = [];
  let n = 100;

  const prisma = {
    chatQuestion: { findMany: jest.fn(scoped(() => questions)) },
    chatSimpleService: { findMany: jest.fn(scoped(() => services)) },
    chatWebPage: { findMany: jest.fn(scoped(() => webPages)) },
    chatSettings: {
      findUnique: jest.fn(({ where }: { where: { tenantId: string } }) =>
        Promise.resolve(
          where.tenantId === T ? { allowedOrigins: [SITE] } : null,
        ),
      ),
    },
    tenant: {
      findUnique: jest.fn(({ where }: { where: { id: string } }) =>
        Promise.resolve(where.id === T ? { features } : null),
      ),
    },
    chatChangeSet: {
      create: jest.fn(({ data }: { data: Row }) => {
        const set = {
          ...data,
          id: id(++n),
          status: 'pending',
          updatedAt: new Date('2026-12-30T10:00:00.000Z'),
          error: null,
        };
        sets.push(set);
        return Promise.resolve(set);
      }),
      update: jest.fn(
        ({ where, data }: { where: { id: string }; data: Row }) => {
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
          where: { id: string; tenantId: string; updatedAt?: Date };
          data: Row;
        }) => {
          const set = sets.find(
            (row) =>
              row.id === where.id &&
              row.tenantId === where.tenantId &&
              row.status === 'pending' &&
              (!where.updatedAt ||
                row.updatedAt.getTime() === where.updatedAt.getTime()),
          );
          if (set) Object.assign(set, data);
          return Promise.resolve({ count: set ? 1 : 0 });
        },
      ),
      findFirst: jest.fn(
        ({ where }: { where: { id: string; tenantId: string } }) => {
          const set = sets.find(
            (row) => row.id === where.id && row.tenantId === where.tenantId,
          );
          if (!set) return Promise.resolve(null);
          const own = drafts
            .filter((draft) => draft.changeSetId === set.id)
            .sort((a, b) => a.position - b.position);
          return Promise.resolve({ ...set, drafts: own });
        },
      ),
    },
    chatDraft: {
      findMany: jest.fn(
        ({ where }: { where: { changeSetId: string; status?: string } }) =>
          Promise.resolve(
            drafts
              .filter(
                (draft) =>
                  draft.changeSetId === where.changeSetId &&
                  (!where.status || draft.status === where.status),
              )
              .sort((a, b) => a.position - b.position),
          ),
      ),
      createMany: jest.fn(({ data }: { data: Row[] }) => {
        drafts = [
          ...drafts,
          ...data.map((row) => ({
            ...row,
            id: id(++n),
            status: 'pending',
            position: Number(row.position),
            before: stored(row.before),
          })),
        ];
        return Promise.resolve({ count: data.length });
      }),
      update: jest.fn(
        ({ where, data }: { where: { id: string }; data: Row }) => {
          const draft = drafts.find((row) => row.id === where.id)!;
          Object.assign(draft, data, {
            before: stored(data.before ?? draft.before),
          });
          return Promise.resolve(draft);
        },
      ),
      updateMany: jest.fn(() => Promise.resolve({ count: 0 })),
    },
    $transaction: jest.fn((work: unknown): Promise<unknown> =>
      typeof work === 'function'
        ? (work as (tx: unknown) => Promise<unknown>)(prisma)
        : Promise.all(work as Promise<unknown>[]),
    ),
  };
  const questionService = {
    create: jest.fn(() => Promise.resolve({})),
    update: jest.fn(() => Promise.resolve({})),
    delete: jest.fn(() => Promise.resolve({ success: true })),
  };
  const serviceService = {
    create: jest.fn(() => Promise.resolve({})),
    update: jest.fn(() => Promise.resolve({})),
    delete: jest.fn(() => Promise.resolve({ success: true })),
  };
  const pageService = {
    add: jest.fn(() =>
      Promise.resolve({
        added: 1,
        skipped: [] as { url: string; reason: string; code?: string }[],
        moreSkipped: 0,
      }),
    ),
    update: jest.fn(() => Promise.resolve({})),
    delete: jest.fn(() => Promise.resolve({ success: true })),
  };
  const service = new ChatDraftService(
    prisma as unknown as PrismaService,
    questionService as unknown as ChatQuestionService,
    serviceService as unknown as ChatSimpleServices,
    pageService as unknown as ChatWebPages,
  );
  return {
    service,
    questions,
    services,
    webPages,
    questionService,
    serviceService,
    pageService,
  };
}

const drafter = { userId: 'u1', apiTokenId: 'tok1' };
const body = (drafts: unknown[], extra: object = {}) =>
  CreateChatDraftsSchema.parse({
    title: 'Frakt',
    summary: 'Fri frakt från 499 kr.',
    drafts,
    ...extra,
  });
const shipping = {
  action: 'createQuestion',
  question: 'Vad kostar frakten?',
  answer: 'Frakten är gratis när du handlar för minst 499 kr.',
} as const;

describe('ChatDraftService', () => {
  it('drafts a new question and a change, keeping the question as it was', async () => {
    const { service } = setup();
    const set = await service.create(
      T,
      drafter,
      body([
        shipping,
        {
          action: 'updateQuestion',
          questionId: DROP_IN,
          question: 'Behöver jag boka tid?',
          answer: 'Nej, vi har drop-in alla dagar.',
        },
      ]),
    );
    expect(set.drafts.map((draft) => draft.targetId)).toEqual([
      'new:vad kostar frakten?',
      DROP_IN,
    ]);
    expect(set.drafts[1].before).toEqual({
      question: 'Behöver jag boka tid?',
      answer: 'Nej, vi har drop-in.',
    });
    // Only the changed field is shown, and nothing changed since
    expect(set.drafts[1].view).toEqual({
      kind: 'question',
      name: 'Behöver jag boka tid?',
      fields: [
        {
          field: 'answer',
          before: 'Nej, vi har drop-in.',
          after: 'Nej, vi har drop-in alla dagar.',
        },
      ],
      changedSince: false,
    });
  });

  it('refuses another shop’s question and warns of a question the bot has', async () => {
    const { service } = setup();
    await expect(
      service.create(
        T,
        drafter,
        body([{ action: 'deleteQuestion', questionId: OTHER_TENANTS }]),
      ),
    ).rejects.toThrow(BadRequestException);
    const set = await service.create(
      T,
      drafter,
      body([{ ...shipping, question: ' behöver jag  boka tid? ' }]),
    );
    expect(set.drafts[0].warnings).toEqual([
      draftMessage('sameQuestionExists', {
        question: 'behöver jag  boka tid?',
      }),
    ]);
  });

  it('replaces a new question drafted again in the same set', async () => {
    const { service } = setup();
    const first = await service.create(T, drafter, body([shipping]));
    const second = await service.create(T, drafter, {
      changeSetId: first.id,
      drafts: [{ ...shipping, answer: 'Fri frakt från 499 kr.' }],
    });
    expect(second.drafts).toHaveLength(1);
    expect(second.drafts[0].payload).toMatchObject({
      answer: 'Fri frakt från 499 kr.',
    });
  });

  it('saves through the Chat screen’s saves, a service whole', async () => {
    const { service, questionService, serviceService } = setup();
    const set = await service.create(
      T,
      drafter,
      body([
        shipping,
        {
          action: 'updateService',
          serviceId: SCREEN,
          service: { name: 'Skärmbyte', price: 1400 },
        },
      ]),
    );
    const done = await service.approve(T, set.id, 'admin1', {
      excludeDraftIds: [],
      seenUpdatedAt: set.updatedAt.toISOString(),
    });
    expect(done.status).toBe('applied');
    expect(questionService.create).toHaveBeenCalledWith(T, {
      question: shipping.question,
      answer: shipping.answer,
    });
    // Left out: empty, and not a "from" price
    expect(serviceService.update).toHaveBeenCalledWith(T, SCREEN, {
      name: 'Skärmbyte',
      category: null,
      price: 1400,
      priceIsFrom: false,
      priceTo: null,
      duration: null,
      description: null,
      link: null,
      bookingLink: null,
    });
  });

  it('refuses service drafts when the bot answers from the shop’s catalog', async () => {
    const { service } = setup(['chat', 'catalog']);
    await expect(
      service.create(
        T,
        drafter,
        body([
          shipping,
          { action: 'createService', service: { name: 'Batteri', price: 600 } },
        ]),
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('skips a question changed or removed after drafting', async () => {
    const { service, questions, services, questionService, serviceService } =
      setup();
    const set = await service.create(
      T,
      drafter,
      body([
        {
          action: 'updateQuestion',
          questionId: DROP_IN,
          question: 'Drop-in?',
          answer: 'Ja.',
        },
        { action: 'deleteService', serviceId: SCREEN },
      ]),
    );
    questions[0].answer = 'Ändrad på skärmen.';
    services.splice(0, 1);
    const done = await service.approve(T, set.id, 'admin1', {
      excludeDraftIds: [],
      seenUpdatedAt: set.updatedAt.toISOString(),
    });
    expect(done.drafts.map((draft) => [draft.status, draft.error])).toEqual([
      ['stale', draftMessage('recordEdited')],
      ['stale', draftMessage('recordDeleted')],
    ]);
    expect(questionService.update).not.toHaveBeenCalled();
    expect(serviceService.delete).not.toHaveBeenCalled();
  });

  it('refuses an approval of the set as it was before more drafts came', async () => {
    const { service } = setup();
    const set = await service.create(T, drafter, body([shipping]));
    await expect(
      service.approve(T, set.id, 'admin1', {
        excludeDraftIds: [],
        seenUpdatedAt: '2026-12-29T10:00:00.000Z',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('drafts web pages only on the shop’s Allowed websites, once', async () => {
    const { service } = setup();
    const set = await service.create(
      T,
      drafter,
      body([
        { action: 'addWebPage', url: `${SITE}/policies/refund-policy#top` },
        { action: 'updateWebPage', pageId: SHIPPING_PAGE, included: false },
      ]),
    );
    expect(set.drafts.map((draft) => draft.view)).toEqual([
      {
        kind: 'webPage',
        name: `${SITE}/policies/refund-policy`,
        fields: [
          {
            field: 'url',
            before: null,
            after: `${SITE}/policies/refund-policy`,
          },
          { field: 'included', before: null, after: true },
        ],
        changedSince: false,
      },
      {
        kind: 'webPage',
        name: `${SITE}/policies/shipping-policy`,
        fields: [{ field: 'included', before: true, after: false }],
        changedSince: false,
      },
    ]);
    for (const url of [
      'https://elsewhere.example/policies',
      `${SITE}/policies/shipping-policy`,
    ]) {
      await expect(
        service.create(T, drafter, body([{ action: 'addWebPage', url }])),
      ).rejects.toThrow(BadRequestException);
    }
    // Another shop's page
    await expect(
      service.create(
        't2',
        drafter,
        body([{ action: 'deleteWebPage', pageId: SHIPPING_PAGE }]),
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('adds, ticks and removes pages through the web pages’ saves', async () => {
    const { service, pageService, webPages } = setup();
    const set = await service.create(
      T,
      drafter,
      body([
        { action: 'addWebPage', url: `${SITE}/policies/refund-policy` },
        { action: 'updateWebPage', pageId: SHIPPING_PAGE, included: false },
      ]),
    );
    const done = await service.approve(T, set.id, 'admin1', {
      excludeDraftIds: [],
      seenUpdatedAt: set.updatedAt.toISOString(),
    });
    expect(done.status).toBe('applied');
    expect(pageService.add).toHaveBeenCalledWith(T, [
      `${SITE}/policies/refund-policy`,
    ]);
    expect(pageService.update).toHaveBeenCalledWith(T, SHIPPING_PAGE, false);

    // Unticked on the screen meanwhile: the removal is stale
    const removal = await service.create(
      T,
      drafter,
      body([{ action: 'deleteWebPage', pageId: SHIPPING_PAGE }]),
    );
    webPages[0].included = false;
    const skipped = await service.approve(T, removal.id, 'admin1', {
      excludeDraftIds: [],
      seenUpdatedAt: removal.updatedAt.toISOString(),
    });
    expect(skipped.drafts[0].status).toBe('stale');
    expect(pageService.delete).not.toHaveBeenCalled();
  });

  it('skips a page added on the screen after drafting', async () => {
    const { service, pageService } = setup();
    pageService.add.mockResolvedValueOnce({
      added: 0,
      skipped: [
        { url: `${SITE}/terms`, reason: 'Already in the list', code: 'listed' },
      ],
      moreSkipped: 0,
    });
    const set = await service.create(
      T,
      drafter,
      body([{ action: 'addWebPage', url: `${SITE}/terms` }]),
    );
    const done = await service.approve(T, set.id, 'admin1', {
      excludeDraftIds: [],
      seenUpdatedAt: set.updatedAt.toISOString(),
    });
    expect(done.drafts.map((draft) => [draft.status, draft.error])).toEqual([
      ['stale', draftMessage('webPageListed')],
    ]);
  });

  it('finds no set of another shop', async () => {
    const { service } = setup();
    const set = await service.create(T, drafter, body([shipping]));
    await expect(service.findOne('t2', set.id)).rejects.toThrow(
      'Change set not found',
    );
  });
});
