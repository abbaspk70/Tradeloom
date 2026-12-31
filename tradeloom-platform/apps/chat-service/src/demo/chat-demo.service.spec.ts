import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { PrismaService } from '@app/shared';
import type { ChatReplyService } from '../answers/chat-reply.service';
import type { ChatWebPages } from '../knowledge/chat-web-pages';
import { ChatDemoService, withWwwTwin } from './chat-demo.service';

describe('ChatDemoService', () => {
  const prisma = {
    tenant: { findFirst: jest.fn() },
    chatSettings: { upsert: jest.fn() },
    chatWebPage: { findMany: jest.fn() },
  };
  const webPages = {
    addSitemap: jest.fn(),
    add: jest.fn(),
    list: jest.fn(),
    readAgain: jest.fn(),
  };
  const replies = { reply: jest.fn() };
  const service = new ChatDemoService(
    prisma as unknown as PrismaService,
    webPages as unknown as ChatWebPages,
    replies as unknown as ChatReplyService,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.tenant.findFirst.mockResolvedValue({
      domain: 'https://www.example.se',
    });
    prisma.chatWebPage.findMany.mockResolvedValue([]);
  });

  it('allows only the demo’s website and reads its sitemap', async () => {
    webPages.addSitemap.mockResolvedValue({ added: 12 });
    await expect(service.readSite('t9')).resolves.toEqual({
      added: 12,
      fromSitemap: true,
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
    expect(webPages.addSitemap).toHaveBeenCalledWith(
      't9',
      'https://www.example.se/sitemap.xml',
    );
  });

  it('reads failed pages again (a redirect refused before)', async () => {
    prisma.chatWebPage.findMany.mockResolvedValue([{ id: 'p1' }]);
    webPages.addSitemap.mockResolvedValue({ added: 0 });
    await service.readSite('t9');
    expect(prisma.chatWebPage.findMany).toHaveBeenCalledWith({
      where: { tenantId: 't9', status: 'failed' },
      select: { id: true },
    });
    expect(webPages.readAgain).toHaveBeenCalledWith('t9', 'p1');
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
    webPages.addSitemap.mockRejectedValue(new BadRequestException('empty'));
    webPages.add.mockResolvedValue({ added: 1 });
    await expect(service.readSite('t9')).resolves.toEqual({
      added: 1,
      fromSitemap: false,
    });
    expect(webPages.add).toHaveBeenCalledWith('t9', [
      'https://www.example.se/',
    ]);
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
