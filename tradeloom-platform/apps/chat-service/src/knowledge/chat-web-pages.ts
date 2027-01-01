import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { ChatWebPage, Prisma } from '@prisma/client';
import {
  MAX_CHAT_WEB_PAGES,
  PrismaService,
  apiError,
  getErrorMessage,
} from '@app/shared';
import type {
  ChatWebPageSkipCode,
  ChatWebPageResponse,
  ChatWebPagesAddedResponse,
} from '@app/shared';
import { ChatPageQueue } from './chat-page-queue';
import { webPageFacts } from './facts';
import { PageReadError, SITEMAP_LIMITS, fetchPage } from './page-fetch';
import {
  MAX_CHILD_SITEMAPS,
  MAX_PARTS,
  PART_LENGTH,
  pageAddress,
  pageText,
  sitemapUrls,
  textParts,
  withHomeFooter,
} from './page-text';

/** A page is read again after this many days */
export const READ_AGAIN_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;
// More of a page's text than its facts use is not kept
const MAX_TEXT_LENGTH = MAX_PARTS * PART_LENGTH;
// Skipped addresses listed in an answer; the rest are counted
const MAX_SKIPPED_LISTED = 20;
// Addresses taken from one sitemap before the limit is applied
const MAX_SITEMAP_URLS = 1000;

// The English reason of each skip code (the screens show the code's text)
const SKIP_REASONS: Record<ChatWebPageSkipCode, string> = {
  listed: 'Already in the list',
  notHttps: 'Only https addresses are read',
  notAllowed:
    'Not one of your website addresses (add it under Chat → Settings)',
  limit: `At most ${MAX_CHAT_WEB_PAGES} pages`,
};

/**
 * Pages of the shop's own website the bot reads (docs/design/chatbot.md § 2, § 10). The shop
 * adds addresses or its sitemap; each page is read at once (ChatPagesWorker) and again every
 * READ_AGAIN_DAYS, its text kept and written as web_page facts in the same transaction. Only
 * addresses on the shop's website addresses (ChatSettings.allowedOrigins) are read.
 */
@Injectable()
export class ChatWebPages {
  private readonly logger = new Logger(ChatWebPages.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: ChatPageQueue,
  ) {}

  async list(tenantId: string): Promise<ChatWebPageResponse[]> {
    const rows = await this.prisma.chatWebPage.findMany({
      where: { tenantId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: MAX_CHAT_WEB_PAGES,
    });
    return rows.map(toResponse);
  }

  /** Adds the addresses not yet in the list, up to MAX_CHAT_WEB_PAGES, and queues their reads */
  async add(
    tenantId: string,
    urls: string[],
  ): Promise<ChatWebPagesAddedResponse> {
    const [allowed, existing] = await Promise.all([
      this.allowedOrigins(tenantId),
      this.prisma.chatWebPage.findMany({
        where: { tenantId },
        select: { url: true },
      }),
    ]);
    const known = new Set(existing.map((row) => row.url));
    let room = MAX_CHAT_WEB_PAGES - existing.length;
    const accepted: string[] = [];
    const skipped: {
      url: string;
      reason: string;
      code: ChatWebPageSkipCode;
    }[] = [];
    for (const url of urls) {
      const address = pageAddress(url);
      const code: ChatWebPageSkipCode | null = known.has(address)
        ? 'listed'
        : !address.startsWith('https://')
          ? 'notHttps'
          : !allowed.has(new URL(address).origin)
            ? 'notAllowed'
            : room <= 0
              ? 'limit'
              : null;
      if (code) {
        skipped.push({ url: address, reason: SKIP_REASONS[code], code });
        continue;
      }
      known.add(address);
      accepted.push(address);
      room--;
    }
    const created = accepted.length
      ? await this.prisma.chatWebPage.createManyAndReturn({
          data: accepted.map((url) => ({ tenantId, url })),
          select: { id: true },
          skipDuplicates: true,
        })
      : [];
    await this.queue.read(
      tenantId,
      created.map((row) => row.id),
    );
    return {
      added: created.length,
      skipped: skipped.slice(0, MAX_SKIPPED_LISTED),
      moreSkipped: Math.max(0, skipped.length - MAX_SKIPPED_LISTED),
    };
  }

  /** Adds the pages a sitemap lists (a sitemap index: its first MAX_CHILD_SITEMAPS sitemaps) */
  async addSitemap(
    tenantId: string,
    url: string,
  ): Promise<ChatWebPagesAddedResponse> {
    const { pages } = await this.sitemapPages(tenantId, url);
    return this.add(tenantId, pages);
  }

  /**
   * The https pages a sitemap lists, and the child sitemaps of an index; `orderChildren`
   * decides which MAX_CHILD_SITEMAPS children are read first (a demo reads a store's pages
   * before its products). 400 `sitemapEmpty` without a page.
   */
  async sitemapPages(
    tenantId: string,
    url: string,
    orderChildren: (sitemaps: string[]) => string[] = (sitemaps) => sitemaps,
  ): Promise<{ pages: string[]; sitemaps: string[] }> {
    const allowed = await this.allowedOrigins(tenantId);
    const isAllowed = (origin: string) => allowed.has(origin);
    const sitemap = await this.readSitemap(url, isAllowed);
    const pages = [...sitemap.pages];
    for (const child of orderChildren(sitemap.sitemaps).slice(
      0,
      MAX_CHILD_SITEMAPS,
    )) {
      if (pages.length >= MAX_SITEMAP_URLS) break;
      // A child that cannot be read leaves out its pages, not the others'
      const read = await this.readSitemap(child, isAllowed).catch(
        (error: unknown) => {
          this.logger.warn({
            event: 'chat_child_sitemap_unread',
            tenantId,
            sitemap: child,
            error: getErrorMessage(error),
          });
          return null;
        },
      );
      pages.push(...(read?.pages ?? []));
    }
    const valid = pages.filter(isHttpsUrl).slice(0, MAX_SITEMAP_URLS);
    if (valid.length === 0) {
      throw new BadRequestException(apiError('sitemapEmpty'));
    }
    return { pages: valid, sitemaps: sitemap.sitemaps };
  }

  /** Ticks or unticks a page: its facts are written or removed in the same transaction */
  async update(
    tenantId: string,
    id: string,
    included: boolean,
  ): Promise<ChatWebPageResponse> {
    const row = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.chatWebPage.updateMany({
        where: { id, tenantId },
        data: { included },
      });
      if (count === 0) throw new NotFoundException(apiError('webPageNotFound'));
      const page = await tx.chatWebPage.findFirstOrThrow({
        where: { id, tenantId },
      });
      await writeFacts(tx, page);
      return page;
    });
    return toResponse(row);
  }

  /** "Read again": now instead of at the weekly read */
  async readAgain(tenantId: string, id: string): Promise<{ queued: true }> {
    const { count } = await this.prisma.chatWebPage.updateMany({
      where: { id, tenantId },
      data: { status: 'waiting' },
    });
    if (count === 0) throw new NotFoundException(apiError('webPageNotFound'));
    await this.queue.read(tenantId, [id]);
    return { queued: true };
  }

  async delete(tenantId: string, id: string): Promise<{ success: true }> {
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.chatWebPage.deleteMany({
        where: { id, tenantId },
      });
      if (count === 0) throw new NotFoundException(apiError('webPageNotFound'));
      await tx.chatKnowledge.deleteMany({
        where: { tenantId, sourceType: 'web_page', groupId: id },
      });
    });
    return { success: true };
  }

  /**
   * Reads a page (ChatPagesWorker) and stores its text and facts. A failed read is stored as
   * the page's error; a passing failure (timeout, server error) keeps the last text for the
   * bot, a lasting one (gone, no longer the shop's website) removes it.
   */
  async read(tenantId: string, pageId: string): Promise<void> {
    const [page, tenant, allowed] = await Promise.all([
      this.prisma.chatWebPage.findFirst({ where: { id: pageId, tenantId } }),
      this.prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { features: true },
      }),
      this.allowedOrigins(tenantId),
    ]);
    if (!page || !tenant?.features.includes('chat')) return;
    const readAt = new Date();
    let result:
      { title: string | null; text: string } | { error: PageReadError };
    try {
      const fetched = await fetchPage(
        page.url,
        (origin) => allowed.has(origin),
        'html',
      );
      const read = pageText(fetched.body);
      const text = withHomeFooter(
        page.url,
        read.text,
        fetched.body,
        MAX_TEXT_LENGTH,
      );
      result = text
        ? { title: read.title, text }
        : { error: new PageReadError('The page has no text') };
    } catch (error) {
      if (!(error instanceof PageReadError)) throw error;
      result = { error };
    }
    const data: Prisma.ChatWebPageUpdateManyMutationInput =
      'error' in result
        ? {
            status: 'failed',
            error: result.error.message,
            readAt,
            ...(!result.error.passing && { text: null }),
          }
        : {
            status: 'read',
            error: null,
            readAt,
            title: result.title,
            text: result.text,
          };
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.chatWebPage.updateMany({
        where: { id: pageId, tenantId },
        data,
      });
      // Removed while it was read
      if (count === 0) return;
      const updated = await tx.chatWebPage.findFirstOrThrow({
        where: { id: pageId, tenantId },
      });
      await writeFacts(tx, updated);
    });
    this.logger.log({
      event: 'chat_page_read',
      tenantId,
      pageId,
      ok: !('error' in result),
      ...('error' in result
        ? { error: result.error.message }
        : { parts: textParts(result.text).length }),
    });
  }

  /** The weekly round: every ticked page not read for READ_AGAIN_DAYS, of every shop */
  async queueDue(at: Date = new Date()): Promise<number> {
    const due = await this.prisma.chatWebPage.findMany({
      where: {
        included: true,
        OR: [
          { readAt: null },
          { readAt: { lt: new Date(at.getTime() - READ_AGAIN_DAYS * DAY_MS) } },
        ],
        tenant: { features: { has: 'chat' } },
      },
      select: { id: true, tenantId: true },
    });
    const byShop = new Map<string, string[]>();
    for (const page of due) {
      byShop.set(page.tenantId, [
        ...(byShop.get(page.tenantId) ?? []),
        page.id,
      ]);
    }
    for (const [tenantId, ids] of byShop) await this.queue.read(tenantId, ids);
    this.logger.log({ event: 'chat_pages_due', pages: due.length });
    return due.length;
  }

  private async readSitemap(
    url: string,
    allowed: (origin: string) => boolean,
  ): Promise<{ pages: string[]; sitemaps: string[] }> {
    try {
      const fetched = await fetchPage(url, allowed, 'xml', SITEMAP_LIMITS);
      return sitemapUrls(fetched.body);
    } catch (error) {
      if (error instanceof PageReadError) {
        throw new BadRequestException(
          apiError('sitemapUnreadable', { error: error.message }),
        );
      }
      throw error;
    }
  }

  private async allowedOrigins(tenantId: string): Promise<Set<string>> {
    const settings = await this.prisma.chatSettings.findUnique({
      where: { tenantId },
      select: { allowedOrigins: true },
    });
    return new Set(settings?.allowedOrigins ?? []);
  }
}

/** The page's facts replace the ones it had: none while unticked or without text */
async function writeFacts(
  tx: Prisma.TransactionClient,
  page: ChatWebPage,
): Promise<void> {
  await tx.chatKnowledge.deleteMany({
    where: {
      tenantId: page.tenantId,
      sourceType: 'web_page',
      groupId: page.id,
    },
  });
  const facts = webPageFacts(page);
  if (facts.length === 0) return;
  await tx.chatKnowledge.createMany({
    data: facts.map((fact) => ({ ...fact, tenantId: page.tenantId })),
  });
}

function isHttpsUrl(url: string): boolean {
  try {
    return new URL(url).protocol === 'https:';
  } catch {
    return false;
  }
}

function toResponse(row: ChatWebPage): ChatWebPageResponse {
  return {
    id: row.id,
    url: row.url,
    included: row.included,
    status: row.status,
    title: row.title,
    error: row.error,
    readAt: row.readAt?.toISOString() ?? null,
    parts: row.text ? textParts(row.text).length : 0,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
