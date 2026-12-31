import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { ChatProductPlatform } from '@prisma/client';
import { PrismaService, apiError, getErrorMessage } from '@app/shared';
import type {
  ChatReplyResponse,
  ChatWebPageResponse,
  DemoSiteRead,
} from '@app/shared';
import { ChatReplyService } from '../answers/chat-reply.service';
import { ChatWebPages } from '../knowledge/chat-web-pages';
import {
  isDemoPage,
  orderDemoSitemaps,
  pickDemoPages,
  storePlatform,
} from './demo-pages';

/**
 * The chat of a demo shop (docs/design/go-to-market.md → M3), for the operator only: its
 * website (the tenant's `domain`, set by auth-service) becomes the chat's one allowed
 * website, its pages are read like any shop's web pages (ChatWebPages: sitemap, else the
 * home page), and Try it talks to its bot. Every call checks that the shop is a demo, so
 * the operator's routes never reach a real shop's chat.
 */
@Injectable()
export class ChatDemoService {
  private readonly logger = new Logger(ChatDemoService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly webPages: ChatWebPages,
    private readonly replies: ChatReplyService,
  ) {}

  async readSite(tenantId: string): Promise<DemoSiteRead> {
    const origin = await this.demoOrigin(tenantId);
    // Both the address typed and its www. twin: most sites redirect one to the other, and the
    // reader follows a redirect only to an allowed website. The widget stays off (it is never
    // put on the prospect's site); the bot speaks Swedish
    const allowedOrigins = withWwwTwin(origin);
    await this.prisma.chatSettings.upsert({
      where: { tenantId },
      create: { tenantId, allowedOrigins, language: 'sv' },
      update: { allowedOrigins },
    });
    await this.dropUnwantedPages(tenantId);
    await this.readFailedAgain(tenantId);
    let sitemap: { pages: string[]; sitemaps: string[] };
    try {
      sitemap = await this.webPages.sitemapPages(
        tenantId,
        `${origin}/sitemap.xml`,
        orderDemoSitemaps,
      );
    } catch (error) {
      // No sitemap (or an empty one): the home page alone
      this.logger.log({
        event: 'demo_sitemap_unread',
        tenantId,
        error: getErrorMessage(error),
      });
      const { added } = await this.webPages.add(tenantId, [`${origin}/`]);
      return { added, fromSitemap: false, store: null };
    }
    const store = await this.searchStore(tenantId, sitemap, allowedOrigins);
    const picked = pickDemoPages(sitemap.pages);
    const { added } = await this.webPages.add(
      tenantId,
      picked.length ? picked : [`${origin}/`],
    );
    return { added, fromSitemap: true, store };
  }

  async pages(tenantId: string): Promise<ChatWebPageResponse[]> {
    await this.demoOrigin(tenantId);
    return this.webPages.list(tenantId);
  }

  async tryMessage(
    tenantId: string,
    input: { conversationId?: string | null; message: string },
  ): Promise<ChatReplyResponse> {
    await this.demoOrigin(tenantId);
    return this.replies.reply(tenantId, { channel: 'try', ...input });
  }

  /** Product pages and pages without anything to learn, read before demos chose their pages */
  private async dropUnwantedPages(tenantId: string): Promise<void> {
    const pages = await this.prisma.chatWebPage.findMany({
      where: { tenantId },
      select: { id: true, url: true },
    });
    for (const page of pages.filter((row) => !isDemoPage(row.url))) {
      await this.webPages.delete(tenantId, page.id);
    }
  }

  /**
   * A Shopify or WooCommerce store's products are searched live while answering (chatbot.md
   * § 11), on the address its sitemap lists them under
   */
  private async searchStore(
    tenantId: string,
    sitemap: { pages: string[]; sitemaps: string[] },
    allowedOrigins: string[],
  ): Promise<ChatProductPlatform | null> {
    const platform = storePlatform(sitemap.pages, sitemap.sitemaps);
    const storeOrigin = new URL(sitemap.pages[0]).origin;
    if (!platform || !allowedOrigins.includes(storeOrigin)) return null;
    await this.prisma.chatSettings.update({
      where: { tenantId },
      data: { productPlatform: platform, productStore: storeOrigin },
    });
    return platform;
  }

  /** Pages that could not be read (a redirect refused before, a site down) are read again */
  private async readFailedAgain(tenantId: string): Promise<void> {
    const failed = await this.prisma.chatWebPage.findMany({
      where: { tenantId, status: 'failed' },
      select: { id: true },
    });
    for (const page of failed) await this.webPages.readAgain(tenantId, page.id);
  }

  private async demoOrigin(tenantId: string): Promise<string> {
    const tenant = await this.prisma.tenant.findFirst({
      where: { id: tenantId, demoUntil: { not: null } },
      select: { domain: true },
    });
    if (!tenant?.domain) throw new NotFoundException(apiError('demoNotFound'));
    return new URL(tenant.domain).origin;
  }
}

/** https://example.se → [https://example.se, https://www.example.se], and the other way round */
export function withWwwTwin(origin: string): string[] {
  const url = new URL(origin);
  const host = url.hostname;
  const twin = host.startsWith('www.') ? host.slice(4) : `www.${host}`;
  return [origin, `${url.protocol}//${twin}${url.port ? `:${url.port}` : ''}`];
}
