import type { PrismaService, TradeInDevice } from '@app/shared';
import { ChatIndexService } from './chat-index.service';

// The store's builder of a device's trade-in data (its own spec is in @app/shared)
const loadTradeInDevice = jest.fn<Promise<TradeInDevice | null>, unknown[]>();
jest.mock('@app/shared', () => ({
  ...jest.requireActual<object>('@app/shared'),
  loadTradeInDevice: (...args: unknown[]) => loadTradeInDevice(...args),
}));
const device: TradeInDevice = {
  roundingStep: 10,
  attributes: [],
  storageLabel: null,
  prices: [{ attributeValueId: null, storage: null, price: 100 }],
  questions: [],
};

const serviceRow = (overrides: Record<string, unknown> = {}) => ({
  id: 's1',
  name: 'Screen repair',
  slug: 'screen-repair',
  price: 1000,
  priceIsFrom: false,
  isActive: true,
  availability: 'in_stock',
  leadTimeDays: null,
  durationMinutes: null,
  durationMaxMinutes: null,
  campaignPrice: null,
  campaignStartsAt: null,
  campaignEndsAt: null,
  entityId: 'e1',
  entity: { name: 'Phone X', slug: 'phone-x' },
  entityVariant: null,
  serviceOption: {
    label: null,
    warrantyMonths: null,
    durationMinutes: null,
    durationMaxMinutes: null,
  },
  serviceTemplate: {
    name: 'Screen',
    isActive: true,
    warrantyMonths: null,
    durationMinutes: null,
    durationMaxMinutes: null,
  },
  ...overrides,
});

describe('ChatIndexService', () => {
  const prisma = {
    tenant: { findUnique: jest.fn() },
    service: { findMany: jest.fn() },
    serviceTemplate: { findMany: jest.fn() },
    tradeInSettings: { findUnique: jest.fn() },
    entity: { findMany: jest.fn() },
    shopLocation: { findMany: jest.fn() },
    chatQuestion: { findMany: jest.fn() },
    chatSimpleService: { findMany: jest.fn() },
    chatWebPage: { findMany: jest.fn().mockResolvedValue([]) },
    chatKnowledge: {
      deleteMany: jest.fn((args: unknown) => ({ op: 'deleteMany', args })),
      createMany: jest.fn((args: unknown) => ({ op: 'createMany', args })),
    },
    $transaction: jest.fn((ops: unknown[]) => Promise.resolve(ops)),
  };
  const service = new ChatIndexService(prisma as unknown as PrismaService);

  const shop = (features: string[]) =>
    prisma.tenant.findUnique.mockResolvedValue({
      features,
      businessProfile: null,
    });

  const replaced = () => ({
    where: (
      prisma.chatKnowledge.deleteMany.mock.calls[0][0] as { where: unknown }
    ).where,
    data: (
      prisma.chatKnowledge.createMany.mock.calls[0][0] as {
        data: { sourceType: string; sourceId: string; tenantId: string }[];
      }
    ).data,
  });

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.service.findMany.mockResolvedValue([]);
    prisma.serviceTemplate.findMany.mockResolvedValue([]);
    prisma.tradeInSettings.findUnique.mockResolvedValue(null);
    prisma.entity.findMany.mockResolvedValue([]);
    prisma.shopLocation.findMany.mockResolvedValue([]);
    loadTradeInDevice.mockResolvedValue(device);
  });

  it('skips a shop without the chat feature', async () => {
    shop(['catalog']);
    await service.index({
      tenantId: 't1',
      target: 'service',
      resourceId: 's1',
    });
    expect(prisma.service.findMany).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('replaces a service’s fact, reading it within the shop', async () => {
    shop(['chat', 'catalog']);
    prisma.service.findMany.mockResolvedValue([serviceRow()]);
    await service.index({
      tenantId: 't1',
      target: 'service',
      resourceId: 's1',
    });
    expect(prisma.service.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 's1', tenantId: 't1' } }),
    );
    const { where, data } = replaced();
    expect(where).toEqual({
      sourceType: 'service',
      sourceId: 's1',
      tenantId: 't1',
    });
    expect(data).toEqual([
      expect.objectContaining({
        sourceType: 'service',
        sourceId: 's1',
        tenantId: 't1',
      }),
    ]);
  });

  it('removes the fact of a deleted or inactive service', async () => {
    shop(['chat', 'catalog']);
    prisma.service.findMany.mockResolvedValue([
      serviceRow({ isActive: false }),
    ]);
    await service.index({
      tenantId: 't1',
      target: 'service',
      resourceId: 's1',
    });
    expect(replaced().data).toEqual([]);
  });

  it('gives no service facts without catalog, and no trade-in facts without trade_in', async () => {
    shop(['chat']);
    prisma.service.findMany.mockResolvedValue([serviceRow()]);
    prisma.entity.findMany.mockResolvedValue([
      {
        id: 'e1',
        name: 'Phone X',
        slug: 'phone-x',
      },
    ]);
    await service.index({ tenantId: 't1', target: 'entity', resourceId: 'e1' });
    expect(replaced().data).toEqual([]);
  });

  it('replaces an entity’s services and trade-in prices, also those moved away', async () => {
    shop(['chat', 'catalog', 'trade_in']);
    prisma.service.findMany.mockResolvedValue([serviceRow()]);
    prisma.entity.findMany.mockResolvedValue([
      {
        id: 'e1',
        name: 'Phone X',
        slug: 'phone-x',
      },
    ]);
    await service.index({ tenantId: 't1', target: 'entity', resourceId: 'e1' });
    expect(prisma.service.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { entityId: 'e1', tenantId: 't1' } }),
    );
    const { where, data } = replaced();
    expect(where).toEqual({
      OR: [
        { groupId: 'e1' },
        { sourceType: 'service', sourceId: { in: ['s1'] } },
      ],
      tenantId: 't1',
    });
    expect(data.map((fact) => fact.sourceType)).toEqual([
      'service',
      'trade_in',
    ]);
    // The device as the store's picker has it, by the job's tenant
    expect(loadTradeInDevice).toHaveBeenCalledWith(prisma, 't1', 'e1');
    expect(data[1]).toHaveProperty('data.prices', [
      { storage: null, price: 100 },
    ]);
  });

  it('rebuilds the whole shop for the business profile and for `all`', async () => {
    shop(['chat', 'catalog']);
    prisma.service.findMany.mockResolvedValue([serviceRow()]);
    prisma.chatQuestion.findMany.mockResolvedValue([
      { id: 'q1', question: 'Drop-in?', answer: 'Ja.' },
    ]);
    await service.index({ tenantId: 't1', target: 'business' });
    expect(prisma.service.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tenantId: 't1' } }),
    );
    expect(prisma.chatQuestion.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tenantId: 't1' } }),
    );
    expect(replaced().where).toEqual({ tenantId: 't1' });
    // The shop's own questions are written again with the rest
    expect(replaced().data.map((fact) => fact.sourceType)).toContain('faq');
  });

  it('rebuilds a chat-only shop with its own services', async () => {
    shop(['chat']);
    prisma.chatQuestion.findMany.mockResolvedValue([]);
    prisma.chatSimpleService.findMany.mockResolvedValue([
      {
        id: 'cs1',
        name: 'Däckbyte',
        price: 499,
        priceIsFrom: true,
        duration: '30 min',
        description: null,
        link: null,
      },
    ]);
    await service.index({ tenantId: 't1', target: 'all' });
    expect(prisma.chatSimpleService.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tenantId: 't1' } }),
    );
    expect(replaced().data.map((fact) => fact.sourceType)).toEqual([
      'chat_service',
    ]);
  });

  it('gives a shop with `catalog` no facts from its own services list', async () => {
    shop(['chat', 'catalog']);
    prisma.service.findMany.mockResolvedValue([]);
    prisma.chatQuestion.findMany.mockResolvedValue([]);
    await service.index({ tenantId: 't1', target: 'all' });
    expect(prisma.chatSimpleService.findMany).not.toHaveBeenCalled();
  });

  it('writes the ticked pages’ kept text again, without reading them', async () => {
    shop(['chat']);
    prisma.chatQuestion.findMany.mockResolvedValue([]);
    prisma.chatSimpleService.findMany.mockResolvedValue([]);
    prisma.chatWebPage.findMany.mockResolvedValue([
      {
        id: 'p1',
        url: 'https://a.se/frakt',
        title: 'Frakt',
        text: 'Fri frakt över 499 kr',
        included: true,
      },
    ]);
    await service.index({ tenantId: 't1', target: 'all' });
    expect(prisma.chatWebPage.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId: 't1', included: true, text: { not: null } },
      }),
    );
    expect(replaced().data).toEqual([
      expect.objectContaining({
        sourceType: 'web_page',
        sourceId: 'p1:1',
        groupId: 'p1',
        title: 'Web page: Frakt',
        body: 'Page: https://a.se/frakt\nFri frakt över 499 kr',
      }),
    ]);
  });

  it('replaces a service type’s services and the active types’ FAQ entries', async () => {
    shop(['chat', 'catalog']);
    prisma.service.findMany.mockResolvedValue([serviceRow()]);
    prisma.serviceTemplate.findMany.mockResolvedValue([
      {
        id: 'st1',
        name: 'Skärmbyte',
        faq: [{ question: 'Vilken garanti?', answer: 'Ett år.' }],
      },
    ]);
    await service.index({
      tenantId: 't1',
      target: 'service_template',
      resourceId: 'st1',
    });
    expect(prisma.serviceTemplate.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId: 't1', isActive: true },
      }),
    );
    const { where, data } = replaced();
    expect(where).toEqual({
      OR: [
        { sourceType: 'service', sourceId: { in: ['s1'] } },
        { sourceType: 'service_type_faq' },
      ],
      tenantId: 't1',
    });
    expect(data.map((fact) => fact.sourceType)).toEqual([
      'service',
      'service_type_faq',
    ]);
  });

  it('removes a deleted or switched-off type’s FAQ, and gives none without catalog', async () => {
    shop(['chat', 'catalog']);
    await service.index({
      tenantId: 't1',
      target: 'service_template',
      resourceId: 'st1',
    });
    expect(replaced().data).toEqual([]);
    jest.clearAllMocks();
    shop(['chat']);
    await service.index({ tenantId: 't1', target: 'all' });
    expect(prisma.serviceTemplate.findMany).not.toHaveBeenCalled();
  });

  it('replaces the trade-in FAQ facts, and gives none without trade_in', async () => {
    shop(['chat', 'trade_in']);
    prisma.tradeInSettings.findUnique.mockResolvedValue({
      faq: [{ question: 'Hur får jag betalt?', answer: 'Banköverföring.' }],
    });
    await service.index({ tenantId: 't1', target: 'trade_in_faq' });
    expect(prisma.tradeInSettings.findUnique).toHaveBeenCalledWith({
      where: { tenantId: 't1' },
      select: { faq: true },
    });
    const { where, data } = replaced();
    expect(where).toEqual({ sourceType: 'trade_in_faq', tenantId: 't1' });
    expect(data.map((fact) => fact.sourceType)).toEqual(['trade_in_faq']);
    jest.clearAllMocks();
    shop(['chat']);
    await service.index({ tenantId: 't1', target: 'trade_in_faq' });
    expect(prisma.tradeInSettings.findUnique).not.toHaveBeenCalled();
    expect(replaced().data).toEqual([]);
  });

  it('ignores a job without the record it names', async () => {
    shop(['chat', 'catalog']);
    await service.index({ tenantId: 't1', target: 'service' });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
