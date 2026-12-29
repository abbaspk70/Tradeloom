import { Injectable, NotFoundException } from '@nestjs/common';
import {
  EventBusService,
  PrismaService,
  htmlOrNull,
  loadTradeInPageTexts,
  tradeInDeviceIds,
  apiError,
} from '@app/shared';
import type {
  FaqItem,
  SaveTradeInPageTemplatesDto,
  SaveTradeInPageTextDto,
  TradeInPageResponse,
  TradeInPageTemplatesResponse,
} from '@app/shared';

// A blank text is no text: the template applies
const textOrNull = (text: string | null | undefined): string | null =>
  text && text.trim() ? text : null;

// The stored faq column (checked on write); anything else counts as none
const faqOf = (faq: unknown): FaqItem[] =>
  Array.isArray(faq) ? (faq as FaqItem[]) : [];

/**
 * The trade-in pages' texts (docs/design/trade-in.md step 5): the tenant's templates
 * and shared FAQ, and a device's own texts. A change re-syncs the entries it shows on.
 */
@Injectable()
export class TradeInPageService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventBus: EventBusService,
  ) {}

  async getTemplates(tenantId: string): Promise<TradeInPageTemplatesResponse> {
    const settings = await this.prisma.tradeInSettings.findUnique({
      where: { tenantId },
      select: {
        descriptionTemplate: true,
        seoTitleTemplate: true,
        seoDescriptionTemplate: true,
        faq: true,
      },
    });
    return {
      descriptionTemplate: settings?.descriptionTemplate ?? null,
      seoTitleTemplate: settings?.seoTitleTemplate ?? null,
      seoDescriptionTemplate: settings?.seoDescriptionTemplate ?? null,
      faq: faqOf(settings?.faq),
    };
  }

  async saveTemplates(
    tenantId: string,
    dto: SaveTradeInPageTemplatesDto,
  ): Promise<TradeInPageTemplatesResponse> {
    // Only what was sent changes; a blank text clears it
    const data = {
      ...(dto.descriptionTemplate !== undefined && {
        descriptionTemplate: htmlOrNull(dto.descriptionTemplate),
      }),
      ...(dto.seoTitleTemplate !== undefined && {
        seoTitleTemplate: textOrNull(dto.seoTitleTemplate),
      }),
      ...(dto.seoDescriptionTemplate !== undefined && {
        seoDescriptionTemplate: textOrNull(dto.seoDescriptionTemplate),
      }),
      ...(dto.faq !== undefined && { faq: dto.faq }),
    };
    await this.prisma.tradeInSettings.upsert({
      where: { tenantId },
      create: { tenantId, ...data },
      update: data,
    });
    await this.eventBus.resyncTradeIns(
      tenantId,
      await tradeInDeviceIds(this.prisma, tenantId),
      'trade_in_page_templates',
    );
    // The bot answers from the shared FAQ (chat-service's trade_in_faq facts)
    if (dto.faq !== undefined) {
      await this.eventBus.noteForChat(tenantId, 'trade_in_faq');
    }
    return this.getTemplates(tenantId);
  }

  /** A device's own texts and its page as the store would get it. */
  async getPage(
    tenantId: string,
    entityId: string,
  ): Promise<TradeInPageResponse> {
    const [entity, own, highest] = await Promise.all([
      this.prisma.entity.findFirst({
        where: { id: entityId, tenantId },
        select: { id: true },
      }),
      this.prisma.tradeInPageText.findUnique({
        where: { tenantId_entityId: { tenantId, entityId } },
        select: { description: true, seoTitle: true, seoDescription: true },
      }),
      this.prisma.tradeInBasePrice.aggregate({
        where: { tenantId, entityId },
        _max: { price: true },
      }),
    ]);
    if (!entity) throw new NotFoundException(apiError('entityNotFound'));
    const maxPrice = highest._max.price;
    return {
      own: {
        description: own?.description ?? null,
        seoTitle: own?.seoTitle ?? null,
        seoDescription: own?.seoDescription ?? null,
      },
      // A device without a base price has no page
      page:
        maxPrice === null
          ? null
          : await loadTradeInPageTexts(
              this.prisma,
              tenantId,
              entityId,
              Number(maxPrice),
            ),
    };
  }

  async savePage(
    tenantId: string,
    entityId: string,
    dto: SaveTradeInPageTextDto,
  ): Promise<TradeInPageResponse> {
    const entity = await this.prisma.entity.findFirst({
      where: { id: entityId, tenantId },
      select: { id: true },
    });
    if (!entity) throw new NotFoundException(apiError('entityNotFound'));
    const texts = {
      description: htmlOrNull(dto.description),
      seoTitle: textOrNull(dto.seoTitle),
      seoDescription: textOrNull(dto.seoDescription),
    };
    // No text of its own: the row goes, the templates apply
    if (Object.values(texts).every((text) => text === null)) {
      await this.prisma.tradeInPageText.deleteMany({
        where: { tenantId, entityId },
      });
    } else {
      await this.prisma.tradeInPageText.upsert({
        where: { tenantId_entityId: { tenantId, entityId } },
        create: { tenantId, entityId, ...texts },
        update: texts,
      });
    }
    await this.eventBus.resyncTradeIns(
      tenantId,
      [entityId],
      `trade_in_page:${entityId}`,
    );
    return this.getPage(tenantId, entityId);
  }
}
