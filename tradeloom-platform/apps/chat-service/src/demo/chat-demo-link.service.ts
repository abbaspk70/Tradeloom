import { createHash, randomBytes } from 'node:crypto';
import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import {
  EmailOutbox,
  MAX_DEMO_INTERESTS,
  PrismaService,
  apiError,
  getErrorMessage,
  getErrorStack,
  uiLanguageOf,
} from '@app/shared';
import type {
  ChatLanguage,
  ChatReplyResponse,
  DemoInterestDto,
  DemoLinkMade,
  DemoLinkPage,
  DemoLinkState,
} from '@app/shared';
import { ChatReplyService } from '../answers/chat-reply.service';
import { DEFAULT_CHAT_SETTINGS } from '../chat-settings.service';

// The questions through the link the operator sees, newest first
const ASKED_SHOWN = 50;

/** A demo's own text, or '' while it is still the widget's default */
const ownOr = (value: string | undefined, fallback: string) =>
  value && value !== fallback ? value : '';

/** The stored form of a link's secret: sha256, hex */
export function secretHash(secret: string): string {
  return createHash('sha256').update(secret).digest('hex');
}

/**
 * A demo's link (docs/design/go-to-market.md → M3b): the prospect tries their own bot from
 * a link the operator emails them. The operator's side (make, switch off, what happened)
 * names the demo; the page's side has only the link's secret, which decides the shop, and
 * works only while the shop is a demo. Answers go through the same reply code as the widget,
 * counted in the Demo plan's allowance, in their own channel (`demo_link`).
 */
@Injectable()
export class ChatDemoLinkService {
  private readonly logger = new Logger(ChatDemoLinkService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly replies: ChatReplyService,
    private readonly outbox: EmailOutbox,
  ) {}

  /** A new link: the secret once; an earlier link of the demo stops working */
  async make(tenantId: string): Promise<DemoLinkMade> {
    await this.demo(tenantId);
    const secret = randomBytes(32).toString('base64url');
    const data = {
      secretHash: secretHash(secret),
      createdAt: new Date(),
      firstOpenedAt: null,
      lastOpenedAt: null,
    };
    await this.prisma.chatDemoLink.upsert({
      where: { tenantId },
      create: { tenantId, ...data },
      update: data,
    });
    this.logger.log({ event: 'demo_link_made', tenantId });
    return { secret };
  }

  async off(tenantId: string): Promise<{ success: true }> {
    await this.demo(tenantId);
    await this.prisma.chatDemoLink.deleteMany({ where: { tenantId } });
    return { success: true };
  }

  async state(tenantId: string): Promise<DemoLinkState> {
    await this.demo(tenantId);
    const [link, settings, interests, asked] = await Promise.all([
      this.prisma.chatDemoLink.findUnique({
        where: { tenantId },
        select: { createdAt: true, firstOpenedAt: true, lastOpenedAt: true },
      }),
      this.prisma.chatSettings.findUnique({
        where: { tenantId },
        select: { suggestions: true },
      }),
      this.prisma.chatDemoInterest.findMany({
        where: { tenantId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: MAX_DEMO_INTERESTS,
      }),
      this.prisma.chatMessage.findMany({
        where: {
          tenantId,
          role: 'user',
          conversation: { tenantId, channel: 'demo_link' },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: ASKED_SHOWN,
        select: { conversationId: true, text: true, createdAt: true },
      }),
    ]);
    return {
      link: link && {
        createdAt: link.createdAt.toISOString(),
        firstOpenedAt: link.firstOpenedAt?.toISOString() ?? null,
        lastOpenedAt: link.lastOpenedAt?.toISOString() ?? null,
      },
      suggestions: settings?.suggestions ?? [],
      interests: interests.map((interest) => ({
        id: interest.id,
        name: interest.name,
        email: interest.email,
        phone: interest.phone,
        message: interest.message,
        createdAt: interest.createdAt.toISOString(),
      })),
      asked: asked.map((message) => ({
        conversationId: message.conversationId,
        text: message.text,
        createdAt: message.createdAt.toISOString(),
      })),
    };
  }

  /** The questions offered on the page (the widget's suggestions, which a demo has no Look tab for) */
  async setSuggestions(
    tenantId: string,
    suggestions: string[],
  ): Promise<{ success: true }> {
    await this.demo(tenantId);
    await this.prisma.chatSettings.upsert({
      where: { tenantId },
      create: { tenantId, language: 'sv', suggestions },
      update: { suggestions },
    });
    return { success: true };
  }

  /** The page: the shop's bot in its own look and what it read; notes when it was opened */
  async page(secret: string): Promise<DemoLinkPage> {
    const demo = await this.byLink(secret);
    const now = new Date();
    const [settings, pages, interests] = await Promise.all([
      this.prisma.chatSettings.findUnique({
        where: { tenantId: demo.tenantId },
      }),
      this.prisma.chatWebPage.findMany({
        where: { tenantId: demo.tenantId, status: 'read', included: true },
        orderBy: [{ url: 'asc' }, { id: 'asc' }],
        select: { url: true, title: true },
      }),
      this.prisma.chatDemoInterest.count({
        where: { tenantId: demo.tenantId },
      }),
      this.prisma.chatDemoLink.updateMany({
        where: { tenantId: demo.tenantId, firstOpenedAt: null },
        data: { firstOpenedAt: now },
      }),
      this.prisma.chatDemoLink.updateMany({
        where: { tenantId: demo.tenantId },
        data: { lastOpenedAt: now },
      }),
    ]);
    return {
      shopName: demo.name,
      website: demo.website,
      language: (settings?.language ?? 'sv') as ChatLanguage,
      // The widget's defaults are English; a demo has no Look tab, so the page words them
      botName: ownOr(settings?.botName, DEFAULT_CHAT_SETTINGS.botName),
      subtitle: settings?.subtitle ?? '',
      greeting: ownOr(settings?.greeting, DEFAULT_CHAT_SETTINGS.greeting),
      color: settings?.color ?? '#2563eb',
      logoUrl: settings?.logoUrl ?? null,
      suggestions: settings?.suggestions ?? [],
      pages,
      interestSent: interests > 0,
    };
  }

  async ask(
    secret: string,
    input: { conversationId?: string | null; message: string },
  ): Promise<ChatReplyResponse> {
    const demo = await this.byLink(secret);
    return this.replies.reply(demo.tenantId, {
      channel: 'demo_link',
      ...input,
    });
  }

  /**
   * I want this: kept for the operator, who checks it is the owner and hands the shop over;
   * never a hand-over by itself (a link can be forwarded). Each super admin is emailed.
   */
  async interest(dto: DemoInterestDto): Promise<{ success: true }> {
    const demo = await this.byLink(dto.secret);
    const kept = await this.prisma.chatDemoInterest.count({
      where: { tenantId: demo.tenantId },
    });
    if (kept >= MAX_DEMO_INTERESTS) {
      throw new ConflictException(apiError('demoInterestLimit'));
    }
    const interest = await this.prisma.chatDemoInterest.create({
      data: {
        tenantId: demo.tenantId,
        name: dto.name,
        email: dto.email,
        phone: dto.phone ?? null,
        message: dto.message ?? null,
      },
    });
    this.logger.log({ event: 'demo_interest', tenantId: demo.tenantId });
    await this.tellOperators(demo, interest.id, dto);
    return { success: true };
  }

  /** Each super admin, in their language; a failed queue is logged, the request stays */
  private async tellOperators(
    demo: { tenantId: string; name: string },
    interestId: string,
    dto: DemoInterestDto,
  ): Promise<void> {
    // Read-only: the operators (auth-service's table)
    const operators = await this.prisma.user.findMany({
      where: { role: UserRole.SUPER_ADMIN, isActive: true },
      select: { email: true, language: true },
    });
    if (operators.length === 0) {
      this.logger.warn({
        event: 'demo_interest_without_operator',
        tenantId: demo.tenantId,
      });
      return;
    }
    await Promise.all(
      operators.map((operator) =>
        this.outbox
          .queue({
            tenantId: demo.tenantId,
            kind: 'demo_interest_alert',
            to: operator.email,
            language: uiLanguageOf(operator.language),
            data: {
              shopName: demo.name,
              name: dto.name,
              email: dto.email,
              phone: dto.phone ?? null,
              message: dto.message ?? null,
              demoId: demo.tenantId,
            },
            ref: { resourceType: 'chat_demo_interest', resourceId: interestId },
          })
          .catch((error: unknown) =>
            this.logger.error(
              {
                event: 'demo_interest_email_failed',
                tenantId: demo.tenantId,
                error: getErrorMessage(error),
              },
              getErrorStack(error),
            ),
          ),
      ),
    );
  }

  /** The demo a link's secret names; 404 when switched off, replaced, past its end or no longer a demo */
  private async byLink(secret: string) {
    const link = await this.prisma.chatDemoLink.findUnique({
      where: { secretHash: secretHash(secret) },
      select: {
        tenant: {
          select: { id: true, name: true, domain: true, demoUntil: true },
        },
      },
    });
    const tenant = link?.tenant;
    // Past its end a demo waits only for its deleter (or a hand-over): the page stops then
    if (
      !tenant?.demoUntil ||
      tenant.demoUntil <= new Date() ||
      !tenant.domain
    ) {
      throw new NotFoundException(apiError('demoLinkNotFound'));
    }
    return {
      tenantId: tenant.id,
      name: tenant.name,
      website: new URL(tenant.domain).origin,
    };
  }

  /** The operator's routes name a demo; a real shop is refused (404) */
  private async demo(tenantId: string): Promise<void> {
    const found = await this.prisma.tenant.findFirst({
      where: { id: tenantId, demoUntil: { not: null } },
      select: { id: true },
    });
    if (!found) throw new NotFoundException(apiError('demoNotFound'));
  }
}
