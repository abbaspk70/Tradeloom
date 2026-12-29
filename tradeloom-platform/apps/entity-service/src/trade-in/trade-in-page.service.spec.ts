import { NotFoundException } from '@nestjs/common';
import { EventBusService, PrismaService } from '@app/shared';
import { TradeInPageService } from './trade-in-page.service';

const TENANT = '11111111-1111-4111-8111-111111111111';
const DEVICE = '22222222-2222-4222-8222-222222222222';
const OTHER = '33333333-3333-4333-8333-333333333333';

describe('TradeInPageService', () => {
  let prisma: Record<string, Record<string, jest.Mock>>;
  let eventBus: { resyncTradeIns: jest.Mock; noteForChat: jest.Mock };
  let service: TradeInPageService;

  beforeEach(() => {
    prisma = {
      entity: {
        findFirst: jest.fn().mockResolvedValue({ id: DEVICE }),
        findMany: jest
          .fn()
          .mockResolvedValue([
            { id: DEVICE, parentId: null, name: 'iPhone 13' },
          ]),
      },
      tradeInSettings: {
        findUnique: jest.fn().mockResolvedValue({
          descriptionTemplate: null,
          seoTitleTemplate: 'Sälj din {entity_name}',
          seoDescriptionTemplate: null,
          faq: [],
        }),
        upsert: jest.fn().mockResolvedValue({}),
      },
      tradeInPageText: {
        findUnique: jest.fn().mockResolvedValue(null),
        upsert: jest.fn().mockResolvedValue({}),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      tradeInBasePrice: {
        aggregate: jest.fn().mockResolvedValue({ _max: { price: '2500' } }),
        findMany: jest
          .fn()
          .mockResolvedValue([{ entityId: DEVICE }, { entityId: OTHER }]),
      },
      businessProfile: { findUnique: jest.fn().mockResolvedValue(null) },
    };
    eventBus = {
      resyncTradeIns: jest.fn().mockResolvedValue(undefined),
      noteForChat: jest.fn().mockResolvedValue(undefined),
    };
    service = new TradeInPageService(
      prisma as unknown as PrismaService,
      eventBus as unknown as EventBusService,
    );
  });

  it('saves the templates sent, blank ones as null, and re-syncs every priced device', async () => {
    await service.saveTemplates(TENANT, {
      seoTitleTemplate: '  ',
      faq: [{ question: 'Q', answer: 'A' }],
    });
    expect(prisma.tradeInSettings.upsert).toHaveBeenCalledWith({
      where: { tenantId: TENANT },
      create: {
        tenantId: TENANT,
        seoTitleTemplate: null,
        faq: [{ question: 'Q', answer: 'A' }],
      },
      update: { seoTitleTemplate: null, faq: [{ question: 'Q', answer: 'A' }] },
    });
    expect(eventBus.resyncTradeIns).toHaveBeenCalledWith(
      TENANT,
      [DEVICE, OTHER],
      'trade_in_page_templates',
    );
    // The bot's copy of the shared FAQ
    expect(eventBus.noteForChat).toHaveBeenCalledWith(TENANT, 'trade_in_faq');
  });

  it('tells the chat only when the FAQ was sent', async () => {
    await service.saveTemplates(TENANT, {
      seoTitleTemplate: 'Sälj',
      faq: undefined,
    });
    expect(eventBus.noteForChat).not.toHaveBeenCalled();
  });

  it('shows a priced device’s page filled from the templates', async () => {
    const page = await service.getPage(TENANT, DEVICE);
    expect(page.own).toEqual({
      description: null,
      seoTitle: null,
      seoDescription: null,
    });
    expect(page.page?.seoTitle).toBe('Sälj din iPhone 13');
    expect(prisma.tradeInBasePrice.aggregate).toHaveBeenCalledWith({
      where: { tenantId: TENANT, entityId: DEVICE },
      _max: { price: true },
    });
  });

  it('has no page for a device without a base price', async () => {
    prisma.tradeInBasePrice.aggregate.mockResolvedValue({
      _max: { price: null },
    });
    expect((await service.getPage(TENANT, DEVICE)).page).toBeNull();
  });

  it('refuses another tenant’s entity', async () => {
    prisma.entity.findFirst.mockResolvedValue(null);
    await expect(service.getPage(TENANT, DEVICE)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(
      service.savePage(TENANT, DEVICE, { seoTitle: 'x' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.entity.findFirst).toHaveBeenCalledWith({
      where: { id: DEVICE, tenantId: TENANT },
      select: { id: true },
    });
    expect(prisma.tradeInPageText.upsert).not.toHaveBeenCalled();
  });

  it('stores a device’s own texts and re-syncs its entry', async () => {
    await service.savePage(TENANT, DEVICE, {
      seoTitle: 'Egen',
      description: ' ',
    });
    expect(prisma.tradeInPageText.upsert).toHaveBeenCalledWith({
      where: { tenantId_entityId: { tenantId: TENANT, entityId: DEVICE } },
      create: {
        tenantId: TENANT,
        entityId: DEVICE,
        description: null,
        seoTitle: 'Egen',
        seoDescription: null,
      },
      update: { description: null, seoTitle: 'Egen', seoDescription: null },
    });
    expect(eventBus.resyncTradeIns).toHaveBeenCalledWith(
      TENANT,
      [DEVICE],
      `trade_in_page:${DEVICE}`,
    );
  });

  it('removes the row when every own text is blank', async () => {
    await service.savePage(TENANT, DEVICE, {
      description: null,
      seoTitle: '',
      seoDescription: ' ',
    });
    expect(prisma.tradeInPageText.deleteMany).toHaveBeenCalledWith({
      where: { tenantId: TENANT, entityId: DEVICE },
    });
    expect(prisma.tradeInPageText.upsert).not.toHaveBeenCalled();
  });
});
