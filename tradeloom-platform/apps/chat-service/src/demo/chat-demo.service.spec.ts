import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { PrismaService } from '@app/shared';
import type { ChatReplyService } from '../answers/chat-reply.service';
import type { ChatSimpleServices } from '../knowledge/chat-simple-services';
import type { ChatWebPages } from '../knowledge/chat-web-pages';
import { ChatDemoService, withWwwTwin } from './chat-demo.service';

describe('ChatDemoService', () => {
  const prisma = {
    tenant: { findFirst: jest.fn() },
    chatSettings: { upsert: jest.fn(), update: jest.fn() },
    chatWebPage: { findMany: jest.fn() },
  };
  const webPages = {
    sitemapPages: jest.fn(),
    delete: jest.fn(),
    add: jest.fn(),
    list: jest.fn(),
    readAgain: jest.fn(),
  };
  const replies = { reply: jest.fn() };
  const simpleServices = { list: jest.fn(), import: jest.fn() };
  const service = new ChatDemoService(
    prisma as unknown as PrismaService,
    webPages as unknown as ChatWebPages,
    replies as unknown as ChatReplyService,
    simpleServices as unknown as ChatSimpleServices,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.tenant.findFirst.mockResolvedValue({
      domain: 'https://www.example.se',
    });
    prisma.chatWebPage.findMany.mockResolvedValue([]);
  });

  it('imports prices as the demo’s own services, and never for a shop that is not a demo', async () => {
    const dto = {
      rows: [{ name: 'iPhone 15 Skärmbyte', price: 2490 }],
      removeMissing: false,
      dryRun: true,
    };
    simpleServices.import.mockResolvedValue({ created: 1 });
    await expect(service.importServices('t9', dto as never)).resolves.toEqual({
      created: 1,
    });
    expect(simpleServices.import).toHaveBeenCalledWith('t9', dto);
    simpleServices.list.mockResolvedValue([]);
    await expect(service.services('t9')).resolves.toEqual([]);

    prisma.tenant.findFirst.mockResolvedValue(null);
    await expect(service.importServices('real', dto as never)).rejects.toThrow(
      NotFoundException,
    );
    await expect(service.services('real')).rejects.toThrow(NotFoundException);
    expect(simpleServices.import).toHaveBeenCalledTimes(1);
    expect(simpleServices.list).toHaveBeenCalledTimes(1);
  });

  it('allows only the demo’s website and reads its own pages from the sitemap', async () => {
    webPages.sitemapPages.mockResolvedValue({
      pages: [
        'https://www.example.se/laga-skarm/',
        'https://www.example.se/products/case',
        'https://www.example.se/',
        'https://www.example.se/cart',
      ],
      sitemaps: [],
    });
    webPages.add.mockResolvedValue({ added: 2 });
    await expect(service.readSite('t9')).resolves.toEqual({
      added: 2,
      fromSitemap: true,
      store: 'shopify',
    });
    expect(prisma.tenant.findFirst).toHaveBeenCalledWith({
      where: { id: 't9', demoUntil: { not: null } },
      select: { domain: true },
    });
    expect(prisma.chatSettings.upsert).toHaveBeenCalledWith({
      where: { tenantId: 't9' },
      create: {
        tenantId: 't9',
        allowedOrigins: ['https://www.example.se', 'https://example.se'],
        language: 'sv',
      },
      update: {
        allowedOrigins: ['https://www.example.se', 'https://example.se'],
      },
    });
    expect(webPages.sitemapPages).toHaveBeenCalledWith(
      't9',
      'https://www.example.se/sitemap.xml',
      expect.any(Function),
    );
    expect(webPages.add).toHaveBeenCalledWith('t9', [
      'https://www.example.se/',
      'https://www.example.se/laga-skarm/',
    ]);
    // A Shopify store: its products are searched live instead
    expect(prisma.chatSettings.update).toHaveBeenCalledWith({
      where: { tenantId: 't9' },
      data: {
        productPlatform: 'shopify',
        productStore: 'https://www.example.se',
      },
    });
  });

  it('leaves product search off for a site without products', async () => {
    webPages.sitemapPages.mockResolvedValue({
      pages: ['https://www.example.se/kontakt/'],
      sitemaps: [],
    });
    webPages.add.mockResolvedValue({ added: 1 });
    await expect(service.readSite('t9')).resolves.toMatchObject({
      store: null,
    });
    expect(prisma.chatSettings.update).not.toHaveBeenCalled();
  });

  it('deletes pages it would not choose now and reads the others again', async () => {
    prisma.chatWebPage.findMany.mockResolvedValue([
      { id: 'p1', url: 'https://www.example.se/products/a' },
      { id: 'p2', url: 'https://www.example.se/om-oss' },
      { id: 'p3', url: 'https://www.example.se/blogg/nyhet' },
    ]);
    webPages.sitemapPages.mockResolvedValue({
      pages: ['https://www.example.se/', 'https://www.example.se/om-oss'],
      sitemaps: [],
    });
    webPages.add.mockResolvedValue({ added: 1 });
    await service.readSite('t9');
    expect(prisma.chatWebPage.findMany).toHaveBeenCalledWith({
      where: { tenantId: 't9' },
      select: { id: true, url: true },
    });
    expect(webPages.delete.mock.calls).toEqual([
      ['t9', 'p1'],
      ['t9', 'p3'],
    ]);
    expect(webPages.readAgain.mock.calls).toEqual([['t9', 'p2']]);
  });

  it('reads the home page also when the sitemaps leave it out', async () => {
    webPages.sitemapPages.mockResolvedValue({
      pages: [
        'https://www.example.se/category/tips/',
        'https://www.example.se/produkt-tagg/batteri/',
      ],
      sitemaps: [],
    });
    webPages.add.mockResolvedValue({ added: 3 });
    await service.readSite('t9');
    expect(webPages.add).toHaveBeenCalledWith('t9', [
      'https://www.example.se/',
      'https://www.example.se/category/tips/',
      'https://www.example.se/produkt-tagg/batteri/',
    ]);
  });

  it('chooses at most the page limit', async () => {
    webPages.sitemapPages.mockResolvedValue({
      pages: Array.from(
        { length: 60 },
        (_, n) => `https://www.example.se/sida-${n}/`,
      ),
      sitemaps: [],
    });
    webPages.add.mockResolvedValue({ added: 50 });
    await service.readSite('t9');
    const [[, chosen]] = webPages.add.mock.calls as [string, string[]][];
    expect(chosen).toHaveLength(50);
  });

  it('allows the www. twin both ways', () => {
    expect(withWwwTwin('https://phonecare.se')).toEqual([
      'https://phonecare.se',
      'https://www.phonecare.se',
    ]);
    expect(withWwwTwin('https://www.phonecare.se')).toEqual([
      'https://www.phonecare.se',
      'https://phonecare.se',
    ]);
  });

  it('reads the home page when there is no sitemap', async () => {
    prisma.chatWebPage.findMany.mockResolvedValue([
      { id: 'p1', url: 'https://www.example.se/cart' },
      { id: 'p2', url: 'https://www.example.se/om-oss' },
    ]);
    webPages.sitemapPages.mockRejectedValue(new BadRequestException('empty'));
    webPages.add.mockResolvedValue({ added: 1 });
    await expect(service.readSite('t9')).resolves.toEqual({
      added: 1,
      fromSitemap: false,
      store: null,
    });
    expect(webPages.add).toHaveBeenCalledWith('t9', [
      'https://www.example.se/',
    ]);
    // Without a sitemap the pages read before stay, except those a demo never reads
    expect(webPages.delete.mock.calls).toEqual([['t9', 'p1']]);
    expect(webPages.readAgain.mock.calls).toEqual([['t9', 'p2']]);
  });

  it('never reaches a shop that is not a demo', async () => {
    prisma.tenant.findFirst.mockResolvedValue(null);
    await expect(service.readSite('t1')).rejects.toThrow(NotFoundException);
    await expect(service.pages('t1')).rejects.toThrow(NotFoundException);
    await expect(service.tryMessage('t1', { message: 'Hej' })).rejects.toThrow(
      NotFoundException,
    );
    expect(prisma.chatSettings.upsert).not.toHaveBeenCalled();
    expect(replies.reply).not.toHaveBeenCalled();
  });

  it('answers in the Try it channel', async () => {
    replies.reply.mockResolvedValue({ conversationId: 'c1', reply: 'Hej!' });
    await service.tryMessage('t9', { conversationId: 'c1', message: 'Hej' });
    expect(replies.reply).toHaveBeenCalledWith('t9', {
      channel: 'try',
      conversationId: 'c1',
      message: 'Hej',
    });
  });
});
