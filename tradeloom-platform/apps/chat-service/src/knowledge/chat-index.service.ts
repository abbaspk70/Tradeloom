import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { ChatSimpleService, TenantFeature } from '@prisma/client';
import { PrismaService, loadTradeInDevice } from '@app/shared';
import type {
  ChatIndexJob,
  ChatKnowledgeSource,
  ChatKnowledgeSummaryResponse,
} from '@app/shared';
import {
  businessFact,
  questionFact,
  locationFact,
  serviceFact,
  serviceTypeFaqFacts,
  tradeInFaqFacts,
  shopContext,
  simpleServiceFact,
  tradeInFact,
  webPageFacts,
} from './facts';
import { hasSimpleServices } from './chat-simple-services';
import type { KnowledgeFact, ShopContext } from './facts';

const serviceFactSelect = {
  id: true,
  name: true,
  slug: true,
  price: true,
  priceIsFrom: true,
  isActive: true,
  availability: true,
  leadTimeDays: true,
  durationMinutes: true,
  durationMaxMinutes: true,
  campaignPrice: true,
  campaignStartsAt: true,
  campaignEndsAt: true,
  entityId: true,
  entity: { select: { name: true, slug: true } },
  entityVariant: { select: { name: true } },
  serviceOption: {
    select: {
      label: true,
      warrantyMonths: true,
      durationMinutes: true,
      durationMaxMinutes: true,
    },
  },
  serviceTemplate: {
    select: {
      name: true,
      isActive: true,
      warrantyMonths: true,
      durationMinutes: true,
      durationMaxMinutes: true,
    },
  },
} satisfies Prisma.ServiceSelect;

const tradeInFactSelect = {
  id: true,
  name: true,
  slug: true,
} satisfies Prisma.EntitySelect;

// The shop for one job: its plan decides which kinds of facts the bot gets
type IndexContext = { shop: ShopContext; features: TenantFeature[] };

// Rows read, and facts made from those the store shows
type Loaded = { ids: string[]; facts: KnowledgeFact[] };

const SOURCES: ChatKnowledgeSource[] = [
  'service',
  'location',
  'business',
  'trade_in',
  'faq',
  'chat_service',
  'web_page',
  'service_type_faq',
  'trade_in_faq',
];

/**
 * chat-service's copy of the shop's knowledge (docs/design/chatbot.md § 3). A
 * chat-index job names a record; the record is read again from the shared database
 * (read-only, tenant-scoped) and its facts replace the ones it had. Shops without
 * `chat` are skipped; services need `catalog` and trade-in prices `trade_in`.
 */
@Injectable()
export class ChatIndexService {
  private readonly logger = new Logger(ChatIndexService.name);

  constructor(private readonly prisma: PrismaService) {}

  async index(job: ChatIndexJob): Promise<void> {
    const { tenantId, target, resourceId } = job;
    const context = await this.context(tenantId);
    if (!context) {
      this.logger.debug({ event: 'chat_index_skipped', tenantId, target });
      return;
    }
    const shopWide = ['business', 'all', 'trade_in_faq'].includes(target);
    if (!resourceId && !shopWide) {
      this.logger.warn({ event: 'chat_index_no_resource', tenantId, target });
      return;
    }
    const id = resourceId ?? '';
    switch (target) {
      case 'service': {
        const services = await this.services(context, { id });
        return this.replace(
          tenantId,
          { sourceType: 'service', sourceId: id },
          services.facts,
        );
      }
      case 'entity': {
        // Its services carry its name; its trade-in prices are its own fact
        const services = await this.services(context, { entityId: id });
        const tradeIns = await this.tradeIns(context, { id });
        return this.replace(
          tenantId,
          {
            OR: [
              { groupId: id },
              { sourceType: 'service', sourceId: { in: services.ids } },
            ],
          },
          [...services.facts, ...tradeIns.facts],
        );
      }
      case 'service_template': {
        // Its services carry its name and details. The types' FAQ facts are built
        // together (an entry several types share is one fact), so all are replaced; a
        // type switched off or deleted drops out
        const services = await this.services(context, {
          serviceTemplateId: id,
        });
        const faqs = await this.serviceTypeFaqs(context);
        return this.replace(
          tenantId,
          {
            OR: [
              { sourceType: 'service', sourceId: { in: services.ids } },
              { sourceType: 'service_type_faq' },
            ],
          },
          [...services.facts, ...faqs],
        );
      }
      case 'trade_in': {
        // resourceId is the entity (trade-in entries are one per entity)
        const tradeIns = await this.tradeIns(context, { id });
        return this.replace(
          tenantId,
          { sourceType: 'trade_in', sourceId: id },
          tradeIns.facts,
        );
      }
      case 'trade_in_faq':
        return this.replace(
          tenantId,
          { sourceType: 'trade_in_faq' },
          await this.tradeInFaqs(context),
        );
      case 'location': {
        const locations = await this.locations(context, { id });
        return this.replace(
          tenantId,
          { sourceType: 'location', sourceId: id },
          locations.facts,
        );
      }
      case 'business':
      case 'all':
        // The profile's language, currency and booking link are in every fact
        return this.rebuild(context);
    }
  }

  /** How many facts the shop's copy has, per kind */
  async summary(tenantId: string): Promise<ChatKnowledgeSummaryResponse> {
    const [groups, latest] = await this.prisma.$transaction([
      this.prisma.chatKnowledge.groupBy({
        by: ['sourceType'],
        where: { tenantId },
        orderBy: { sourceType: 'asc' },
        _count: { _all: true },
      }),
      this.prisma.chatKnowledge.aggregate({
        where: { tenantId },
        _max: { updatedAt: true },
      }),
    ]);
    const bySource = Object.fromEntries(
      SOURCES.map((source) => [source, 0]),
    ) as Record<ChatKnowledgeSource, number>;
    for (const group of groups) {
      const count = group._count;
      bySource[group.sourceType] =
        typeof count === 'object' ? (count._all ?? 0) : 0;
    }
    return {
      total: Object.values(bySource).reduce((sum, count) => sum + count, 0),
      bySource,
      updatedAt: latest._max.updatedAt?.toISOString() ?? null,
    };
  }

  private async rebuild(context: IndexContext): Promise<void> {
    const tenantId = context.shop.tenantId;
    const [
      services,
      tradeIns,
      locations,
      questions,
      simpleServices,
      pages,
      typeFaqs,
      tradeInFaqs,
    ] = await Promise.all([
      this.services(context, {}),
      this.tradeIns(context, {}),
      this.locations(context, {}),
      this.prisma.chatQuestion.findMany({
        where: { tenantId },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      }),
      // A shop with `catalog` answers from its real services instead
      hasSimpleServices(context.features)
        ? this.prisma.chatSimpleService.findMany({
            where: { tenantId },
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          })
        : Promise.resolve<ChatSimpleService[]>([]),
      // The text kept from the last read: a rebuild never reads the pages again
      this.prisma.chatWebPage.findMany({
        where: { tenantId, included: true, text: { not: null } },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      }),
      this.serviceTypeFaqs(context),
      this.tradeInFaqs(context),
    ]);
    const business = businessFact(context.shop);
    const facts = [
      ...(business ? [business] : []),
      ...locations.facts,
      ...services.facts,
      ...tradeIns.facts,
      ...questions.map(questionFact),
      ...simpleServices.map((row) => simpleServiceFact(row, context.shop)),
      ...pages.flatMap(webPageFacts),
      ...typeFaqs,
      ...tradeInFaqs,
    ];
    await this.replace(tenantId, {}, facts);
    this.logger.log({
      event: 'chat_index_rebuilt',
      tenantId,
      facts: facts.length,
    });
  }

  private async context(tenantId: string): Promise<IndexContext | null> {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: {
        features: true,
        businessProfile: {
          select: {
            name: true,
            website: true,
            email: true,
            phone: true,
            bookingUrl: true,
            locale: true,
            currency: true,
          },
        },
        chatSettings: { select: { serviceLink: true, tradeInLink: true } },
      },
    });
    if (!tenant?.features.includes('chat')) return null;
    return {
      features: tenant.features,
      shop: shopContext(tenantId, tenant.businessProfile, {
        serviceLink: tenant.chatSettings?.serviceLink ?? null,
        tradeInLink: tenant.chatSettings?.tradeInLink ?? null,
      }),
    };
  }

  private async services(
    { shop, features }: IndexContext,
    where: Prisma.ServiceWhereInput,
  ): Promise<Loaded> {
    const rows = await this.prisma.service.findMany({
      where: { ...where, tenantId: shop.tenantId },
      select: serviceFactSelect,
      orderBy: { id: 'asc' },
    });
    const at = new Date();
    return {
      ids: rows.map((row) => row.id),
      facts: features.includes('catalog')
        ? rows.flatMap((row) => serviceFact(row, shop, at) ?? [])
        : [],
    };
  }

  private async tradeIns(
    { shop, features }: IndexContext,
    where: Prisma.EntityWhereInput,
  ): Promise<Loaded> {
    const rows = await this.prisma.entity.findMany({
      where: {
        ...where,
        tenantId: shop.tenantId,
        tradeInBasePrices: { some: {} },
      },
      select: tradeInFactSelect,
      orderBy: { id: 'asc' },
    });
    if (!features.includes('trade_in')) {
      return { ids: rows.map((row) => row.id), facts: [] };
    }
    // Each device as the store's picker asks it (its questions resolved for it), so the
    // estimate in the chat is the store's
    const devices = await Promise.all(
      rows.map((row) => loadTradeInDevice(this.prisma, shop.tenantId, row.id)),
    );
    return {
      ids: rows.map((row) => row.id),
      facts: rows.flatMap((row, index) => {
        const device = devices[index];
        return (device && tradeInFact(row, device, shop)) ?? [];
      }),
    };
  }

  /** The active service types' general FAQ entries; service types are part of `catalog` */
  private async serviceTypeFaqs({
    shop,
    features,
  }: IndexContext): Promise<KnowledgeFact[]> {
    if (!features.includes('catalog')) return [];
    const rows = await this.prisma.serviceTemplate.findMany({
      where: { tenantId: shop.tenantId, isActive: true },
      select: { id: true, name: true, faq: true },
      // In the order the screens list them, so shared entries name them alike
      orderBy: [{ position: 'desc' }, { id: 'asc' }],
    });
    return serviceTypeFaqFacts(rows);
  }

  /** The trade-in pages' shared FAQ entries; trade-in is part of `trade_in` */
  private async tradeInFaqs({
    shop,
    features,
  }: IndexContext): Promise<KnowledgeFact[]> {
    if (!features.includes('trade_in')) return [];
    const settings = await this.prisma.tradeInSettings.findUnique({
      where: { tenantId: shop.tenantId },
      select: { faq: true },
    });
    return tradeInFaqFacts(settings?.faq);
  }

  private async locations(
    { shop }: IndexContext,
    where: Prisma.ShopLocationWhereInput,
  ): Promise<Loaded> {
    const rows = await this.prisma.shopLocation.findMany({
      where: { ...where, tenantId: shop.tenantId },
      orderBy: [{ position: 'asc' }, { id: 'asc' }],
    });
    return {
      ids: rows.map((row) => row.id),
      facts: rows.flatMap((row) => locationFact(row, shop) ?? []),
    };
  }

  /** The scope's facts are replaced by these in one transaction */
  private async replace(
    tenantId: string,
    scope: Prisma.ChatKnowledgeWhereInput,
    facts: KnowledgeFact[],
  ): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.chatKnowledge.deleteMany({ where: { ...scope, tenantId } }),
      this.prisma.chatKnowledge.createMany({
        data: facts.map((fact) => ({ ...fact, tenantId })),
      }),
    ]);
  }
}
