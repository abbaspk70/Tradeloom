import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { PrismaService } from '@app/shared';
import type { ChatPageQueue } from './chat-page-queue';
import { ChatWebPages } from './chat-web-pages';
import { PageReadError, SITEMAP_LIMITS, fetchPage } from './page-fetch';

jest.mock('./page-fetch', () => {
  const actual: Record<string, unknown> = jest.requireActual('./page-fetch');
  return { ...actual, fetchPage: jest.fn() };
});
const fetched = fetchPage as jest.MockedFunction<typeof fetchPage>;
// The data argument of a mocked write
type Written = [{ data: unknown }];

const pageRow = (over: Record<string, unknown> = {}) => ({
  id: 'p1',
  tenantId: 't1',
  url: 'https://a.se/frakt',
  included: true,
  status: 'read',
  title: 'Frakt',
  text: 'Fri frakt',
  error: null,
  readAt: new Date('2026-12-20T00:00:00Z'),
  createdAt: new Date('2026-12-20T00:00:00Z'),
  updatedAt: new Date('2026-12-20T00:00:00Z'),
  ...over,
});

describe('ChatWebPages', () => {
  const tx = {
    chatWebPage: {
      updateMany: jest.fn<Promise<{ count: number }>, Written>(),
      findFirstOrThrow: jest.fn(),
      deleteMany: jest.fn(),
    },
    chatKnowledge: { deleteMany: jest.fn(), createMany: jest.fn() },
  };
  const prisma = {
    chatSettings: { findUnique: jest.fn() },
    tenant: { findUnique: jest.fn() },
    chatWebPage: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      updateMany: jest.fn(),
      createManyAndReturn: jest.fn<Promise<{ id: string }[]>, Written>(),
    },
    $transaction: jest.fn((fn: (client: typeof tx) => Promise<unknown>) =>
      fn(tx),
    ),
  };
  const queue = { read: jest.fn() };
  const pages = new ChatWebPages(
    prisma as unknown as PrismaService,
    queue as unknown as ChatPageQueue,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.chatSettings.findUnique.mockResolvedValue({
      allowedOrigins: ['https://a.se'],
    });
    prisma.tenant.findUnique.mockResolvedValue({ features: ['chat'] });
    tx.chatWebPage.updateMany.mockResolvedValue({ count: 1 });
    tx.chatWebPage.deleteMany.mockResolvedValue({ count: 1 });
  });

  describe('add', () => {
    it('adds new addresses on the shop’s website and queues their reads; says why the rest are left out', async () => {
      prisma.chatWebPage.findMany.mockResolvedValue([
        { url: 'https://a.se/frakt' },
      ]);
      prisma.chatWebPage.createManyAndReturn.mockResolvedValue([{ id: 'p2' }]);
      const result = await pages.add('t1', [
        'https://a.se/frakt#top',
        'https://b.se/x',
        'https://a.se/retur',
        'https://a.se/retur',
      ]);
      expect(prisma.chatWebPage.createManyAndReturn).toHaveBeenCalledWith({
        data: [{ tenantId: 't1', url: 'https://a.se/retur' }],
        select: { id: true },
        skipDuplicates: true,
      });
      expect(queue.read).toHaveBeenCalledWith('t1', ['p2']);
      expect(result).toEqual({
        added: 1,
        skipped: [
          {
            url: 'https://a.se/frakt',
            reason: 'Already in the list',
            code: 'listed',
          },
          {
            url: 'https://b.se/x',
            reason:
              'Not one of your website addresses (add it under Chat → Settings)',
            code: 'notAllowed',
          },
          {
            url: 'https://a.se/retur',
            reason: 'Already in the list',
            code: 'listed',
          },
        ],
        moreSkipped: 0,
      });
    });

    it('stops at the limit', async () => {
      prisma.chatWebPage.findMany.mockResolvedValue(
        Array.from({ length: 49 }, (_, i) => ({ url: `https://a.se/${i}` })),
      );
      prisma.chatWebPage.createManyAndReturn.mockResolvedValue([{ id: 'p50' }]);
      const result = await pages.add('t1', [
        'https://a.se/new1',
        'https://a.se/new2',
      ]);
      expect(
        prisma.chatWebPage.createManyAndReturn.mock.calls[0][0].data,
      ).toEqual([{ tenantId: 't1', url: 'https://a.se/new1' }]);
      expect(result.skipped).toEqual([
        { url: 'https://a.se/new2', reason: 'At most 50 pages', code: 'limit' },
      ]);
    });

    it('reads nothing without website addresses in the settings', async () => {
      prisma.chatSettings.findUnique.mockResolvedValue(null);
      prisma.chatWebPage.findMany.mockResolvedValue([]);
      const result = await pages.add('t1', ['https://a.se/x']);
      expect(prisma.chatWebPage.createManyAndReturn).not.toHaveBeenCalled();
      expect(result.added).toBe(0);
    });
  });

  describe('addSitemap', () => {
    it('reads a sitemap index’s sitemaps and adds their pages', async () => {
      fetched
        .mockResolvedValueOnce({
          url: 'https://a.se/sitemap.xml',
          contentType: 'application/xml',
          body: '<sitemapindex><sitemap><loc>https://a.se/pages.xml</loc></sitemap></sitemapindex>',
        })
        .mockResolvedValueOnce({
          url: 'https://a.se/pages.xml',
          contentType: 'application/xml',
          body: '<urlset><url><loc>https://a.se/om</loc></url></urlset>',
        });
      prisma.chatWebPage.findMany.mockResolvedValue([]);
      prisma.chatWebPage.createManyAndReturn.mockResolvedValue([{ id: 'p1' }]);
      const result = await pages.addSitemap('t1', 'https://a.se/sitemap.xml');
      expect(fetched.mock.calls.map((call) => [call[0], call[2]])).toEqual([
        ['https://a.se/sitemap.xml', 'xml'],
        ['https://a.se/pages.xml', 'xml'],
      ]);
      // The shop's own origins decide what is read
      const allowed = fetched.mock.calls[0][1];
      expect([allowed('https://a.se'), allowed('https://evil.se')]).toEqual([
        true,
        false,
      ]);
      expect(result.added).toBe(1);
      // A sitemap made on request may take longer than a page
      expect(fetched.mock.calls[0][3]).toBe(SITEMAP_LIMITS);
    });

    it('leaves out a child sitemap that cannot be read, not the others’ pages', async () => {
      fetched
        .mockResolvedValueOnce({
          url: 'https://a.se/sitemap.xml',
          contentType: 'application/xml',
          body: '<sitemapindex><sitemap><loc>https://a.se/slow.xml</loc></sitemap><sitemap><loc>https://a.se/pages.xml</loc></sitemap></sitemapindex>',
        })
        .mockRejectedValueOnce(
          new PageReadError('The website did not answer in time', true),
        )
        .mockResolvedValueOnce({
          url: 'https://a.se/pages.xml',
          contentType: 'application/xml',
          body: '<urlset><url><loc>https://a.se/om</loc></url></urlset>',
        });
      prisma.chatWebPage.findMany.mockResolvedValue([]);
      prisma.chatWebPage.createManyAndReturn.mockResolvedValue([{ id: 'p1' }]);
      await expect(
        pages.addSitemap('t1', 'https://a.se/sitemap.xml'),
      ).resolves.toMatchObject({ added: 1 });
    });

    it('answers 400 with the reason when the sitemap cannot be read', async () => {
      fetched.mockRejectedValueOnce(
        new PageReadError('The website answered 404'),
      );
      await expect(
        pages.addSitemap('t1', 'https://a.se/sitemap.xml'),
      ).rejects.toThrow(
        new BadRequestException('The sitemap: The website answered 404'),
      );
    });
  });

  describe('read', () => {
    it('stores the page’s title and text and replaces its facts', async () => {
      prisma.chatWebPage.findFirst.mockResolvedValue(
        pageRow({ status: 'waiting', text: null, title: null }),
      );
      fetched.mockResolvedValue({
        url: 'https://a.se/frakt',
        contentType: 'text/html',
        body: '<title>Frakt</title><main><p>Fri frakt över 499 kr</p></main>',
      });
      tx.chatWebPage.findFirstOrThrow.mockResolvedValue(
        pageRow({ text: 'Fri frakt över 499 kr' }),
      );
      await pages.read('t1', 'p1');
      expect(tx.chatWebPage.updateMany).toHaveBeenCalledWith({
        where: { id: 'p1', tenantId: 't1' },
        data: expect.objectContaining({
          status: 'read',
          error: null,
          title: 'Frakt',
          text: 'Fri frakt över 499 kr',
        }) as unknown,
      });
      expect(tx.chatKnowledge.deleteMany).toHaveBeenCalledWith({
        where: { tenantId: 't1', sourceType: 'web_page', groupId: 'p1' },
      });
      expect(tx.chatKnowledge.createMany).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            tenantId: 't1',
            sourceType: 'web_page',
            sourceId: 'p1:1',
            body: 'Page: https://a.se/frakt\nFri frakt över 499 kr',
          }),
        ],
      });
    });

    it('keeps the last text when the failure is likely to pass, and drops it when it lasts', async () => {
      prisma.chatWebPage.findFirst.mockResolvedValue(pageRow());
      tx.chatWebPage.findFirstOrThrow.mockResolvedValue(pageRow());
      fetched.mockRejectedValueOnce(
        new PageReadError('The website did not answer in time', true),
      );
      await pages.read('t1', 'p1');
      expect(tx.chatWebPage.updateMany.mock.calls[0][0].data).toEqual({
        status: 'failed',
        error: 'The website did not answer in time',
        readAt: expect.any(Date) as unknown,
      });

      tx.chatWebPage.findFirstOrThrow.mockResolvedValue(
        pageRow({ text: null }),
      );
      fetched.mockRejectedValueOnce(
        new PageReadError('The website answered 404'),
      );
      await pages.read('t1', 'p1');
      expect(tx.chatWebPage.updateMany.mock.calls[1][0].data).toEqual(
        expect.objectContaining({ status: 'failed', text: null }),
      );
      // Without text the page has no facts
      expect(tx.chatKnowledge.createMany).toHaveBeenCalledTimes(1);
    });

    it('does nothing for a page removed meanwhile or a shop without chat', async () => {
      prisma.chatWebPage.findFirst.mockResolvedValue(null);
      await pages.read('t1', 'p1');
      prisma.chatWebPage.findFirst.mockResolvedValue(pageRow());
      prisma.tenant.findUnique.mockResolvedValue({ features: ['catalog'] });
      await pages.read('t1', 'p1');
      expect(fetched).not.toHaveBeenCalled();
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });
  });

  it('unticking a page removes its facts; another shop’s page is 404', async () => {
    tx.chatWebPage.findFirstOrThrow.mockResolvedValue(
      pageRow({ included: false }),
    );
    const updated = await pages.update('t1', 'p1', false);
    expect(updated).toEqual(
      expect.objectContaining({ included: false, parts: 1 }),
    );
    expect(updated).not.toHaveProperty('text');
    expect(tx.chatKnowledge.createMany).not.toHaveBeenCalled();
    expect(tx.chatKnowledge.deleteMany).toHaveBeenCalled();

    tx.chatWebPage.updateMany.mockResolvedValue({ count: 0 });
    await expect(pages.update('t2', 'p1', true)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('deletes a page with its facts, scoped by shop', async () => {
    await pages.delete('t1', 'p1');
    expect(tx.chatWebPage.deleteMany).toHaveBeenCalledWith({
      where: { id: 'p1', tenantId: 't1' },
    });
    expect(tx.chatKnowledge.deleteMany).toHaveBeenCalledWith({
      where: { tenantId: 't1', sourceType: 'web_page', groupId: 'p1' },
    });
    tx.chatWebPage.deleteMany.mockResolvedValue({ count: 0 });
    await expect(pages.delete('t2', 'p1')).rejects.toThrow(NotFoundException);
  });

  it('read again: marks the page waiting and queues it; 404 for another shop', async () => {
    prisma.chatWebPage.updateMany.mockResolvedValue({ count: 1 });
    expect(await pages.readAgain('t1', 'p1')).toEqual({ queued: true });
    expect(queue.read).toHaveBeenCalledWith('t1', ['p1']);
    prisma.chatWebPage.updateMany.mockResolvedValue({ count: 0 });
    await expect(pages.readAgain('t2', 'p1')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('queues the ticked pages not read for a week, per shop', async () => {
    prisma.chatWebPage.findMany.mockResolvedValue([
      { id: 'p1', tenantId: 't1' },
      { id: 'p2', tenantId: 't2' },
      { id: 'p3', tenantId: 't1' },
    ]);
    const at = new Date('2026-12-25T03:00:00Z');
    expect(await pages.queueDue(at)).toBe(3);
    expect(prisma.chatWebPage.findMany).toHaveBeenCalledWith({
      where: {
        included: true,
        OR: [
          { readAt: null },
          { readAt: { lt: new Date('2026-12-18T03:00:00Z') } },
        ],
        tenant: { features: { has: 'chat' } },
      },
      select: { id: true, tenantId: true },
    });
    expect(queue.read.mock.calls).toEqual([
      ['t1', ['p1', 'p3']],
      ['t2', ['p2']],
    ]);
  });
});
