import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService, apiError, getErrorMessage } from '@app/shared';
import type {
  ChatReplyResponse,
  ChatWebPageResponse,
  DemoSiteRead,
} from '@app/shared';
import { ChatReplyService } from '../answers/chat-reply.service';
import { ChatWebPages } from '../knowledge/chat-web-pages';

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
    await this.readFailedAgain(tenantId);
    try {
      const { added } = await this.webPages.addSitemap(
        tenantId,
        `${origin}/sitemap.xml`,
      );
      return { added, fromSitemap: true };
    } catch (error) {
      // No sitemap (or an empty one): the home page alone
      this.logger.log({
        event: 'demo_sitemap_unread',
        tenantId,
        error: getErrorMessage(error),
      });
      const { added } = await this.webPages.add(tenantId, [`${origin}/`]);
      return { added, fromSitemap: false };
    }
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
