import { ConflictException, NotFoundException } from '@nestjs/common';
import type { EmailOutbox, PrismaService } from '@app/shared';
import type { ChatReplyService } from '../answers/chat-reply.service';
import { ChatDemoLinkService, secretHash } from './chat-demo-link.service';

describe('ChatDemoLinkService', () => {
  const prisma = {
    tenant: { findFirst: jest.fn() },
    chatDemoLink: {
      upsert: jest.fn(),
      deleteMany: jest.fn(),
      findUnique: jest.fn(),
      updateMany: jest.fn(),
    },
    chatDemoInterest: {
      findMany: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
    },
    chatSettings: { findUnique: jest.fn(), upsert: jest.fn() },
    chatWebPage: { findMany: jest.fn() },
    chatMessage: { findMany: jest.fn() },
    user: { findMany: jest.fn() },
  };
  const replies = { reply: jest.fn() };
  const outbox = { queue: jest.fn() };
  const service = new ChatDemoLinkService(
    prisma as unknown as PrismaService,
    replies as unknown as ChatReplyService,
    outbox as unknown as EmailOutbox,
  );
  const SECRET = 'a'.repeat(43);
  const linked = (demoUntil: Date | null) => ({
    tenant: {
      id: 't9',
      name: 'exempelfix.se',
      domain: 'https://www.exempelfix.se',
      demoUntil,
    },
  });

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.tenant.findFirst.mockResolvedValue({ id: 't9' });
    prisma.chatDemoLink.findUnique.mockResolvedValue(
      linked(new Date(Date.now() + 86_400_000)),
    );
    prisma.chatDemoInterest.count.mockResolvedValue(0);
    prisma.chatDemoInterest.findMany.mockResolvedValue([]);
    prisma.chatMessage.findMany.mockResolvedValue([]);
    prisma.chatWebPage.findMany.mockResolvedValue([]);
    prisma.chatSettings.findUnique.mockResolvedValue(null);
    outbox.queue.mockResolvedValue(undefined);
  });

  it('makes a secret and keeps only its hash, replacing an earlier link', async () => {
    const { secret } = await service.make('t9');
    expect(secret).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const [[call]] = prisma.chatDemoLink.upsert.mock.calls as [
      { where: unknown; update: { secretHash: string; firstOpenedAt: null } },
    ][];
    expect(call.where).toEqual({ tenantId: 't9' });
    expect(call.update.secretHash).toBe(secretHash(secret));
    expect(call.update.secretHash).not.toContain(secret);
    expect(call.update.firstOpenedAt).toBeNull();
  });

  it('never makes or reads a link for a shop that is not a demo', async () => {
    prisma.tenant.findFirst.mockResolvedValue(null);
    await expect(service.make('t1')).rejects.toThrow(NotFoundException);
    await expect(service.state('t1')).rejects.toThrow(NotFoundException);
    await expect(service.setSuggestions('t1', ['Hej'])).rejects.toThrow(
      NotFoundException,
    );
    expect(prisma.tenant.findFirst).toHaveBeenCalledWith({
      where: { id: 't1', demoUntil: { not: null } },
      select: { id: true },
    });
    expect(prisma.chatDemoLink.upsert).not.toHaveBeenCalled();
    expect(prisma.chatSettings.upsert).not.toHaveBeenCalled();
  });

  it('finds the demo by the secret’s hash and answers in its own channel', async () => {
    replies.reply.mockResolvedValue({ conversationId: 'c1', reply: 'Hej!' });
    await service.ask(SECRET, { message: 'Vad kostar skärmbyte?' });
    expect(prisma.chatDemoLink.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { secretHash: secretHash(SECRET) } }),
    );
    expect(replies.reply).toHaveBeenCalledWith('t9', {
      channel: 'demo_link',
      message: 'Vad kostar skärmbyte?',
    });
  });

  it('refuses a link switched off, replaced, past its demo’s end, or of a shop that is no longer a demo', async () => {
    prisma.chatDemoLink.findUnique.mockResolvedValueOnce(null);
    await expect(service.page(SECRET)).rejects.toThrow(NotFoundException);
    // Handed over: demoUntil cleared
    prisma.chatDemoLink.findUnique.mockResolvedValueOnce(linked(null));
    await expect(service.ask(SECRET, { message: 'Hej' })).rejects.toThrow(
      NotFoundException,
    );
    // Past its end, not yet deleted
    prisma.chatDemoLink.findUnique.mockResolvedValueOnce(
      linked(new Date(Date.now() - 1000)),
    );
    await expect(service.page(SECRET)).rejects.toThrow(NotFoundException);
    expect(replies.reply).not.toHaveBeenCalled();
  });

  it('shows the page with what the bot read and notes when it was opened', async () => {
    prisma.chatWebPage.findMany.mockResolvedValue([
      { url: 'https://www.exempelfix.se/', title: 'Exempelfix' },
    ]);
    prisma.chatSettings.findUnique.mockResolvedValue({
      language: 'sv',
      botName: 'Assistant',
      greeting: 'Hi! How can I help you?',
      subtitle: '',
      color: '#0f766e',
      logoUrl: null,
      suggestions: [],
    });
    const page = await service.page(SECRET);
    // The widget's English defaults are left for the page to word
    expect(page).toMatchObject({ botName: '', greeting: '' });
    expect(page).toMatchObject({
      shopName: 'exempelfix.se',
      website: 'https://www.exempelfix.se',
      language: 'sv',
      pages: [{ url: 'https://www.exempelfix.se/', title: 'Exempelfix' }],
      interestSent: false,
    });
    expect(prisma.chatWebPage.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId: 't9', status: 'read', included: true },
      }),
    );
    expect(prisma.chatDemoLink.updateMany).toHaveBeenCalledWith({
      where: { tenantId: 't9', firstOpenedAt: null },
      data: { firstOpenedAt: expect.any(Date) as Date },
    });
  });

  it('keeps I want this for the operators and emails each of them', async () => {
    prisma.chatDemoInterest.create.mockResolvedValue({ id: 'i1' });
    prisma.user.findMany.mockResolvedValue([
      { email: 'op@example.test', language: 'sv' },
    ]);
    await service.interest({
      secret: SECRET,
      name: 'Anna',
      email: 'anna@example.test',
    });
    expect(prisma.chatDemoInterest.create).toHaveBeenCalledWith({
      data: {
        tenantId: 't9',
        name: 'Anna',
        email: 'anna@example.test',
        phone: null,
        message: null,
      },
    });
    expect(outbox.queue).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 't9',
        kind: 'demo_interest_alert',
        to: 'op@example.test',
        language: 'sv',
        data: expect.objectContaining({ demoId: 't9', name: 'Anna' }) as object,
      }),
    );
  });

  it('keeps at most 20 requests per demo', async () => {
    prisma.chatDemoInterest.count.mockResolvedValue(20);
    await expect(
      service.interest({ secret: SECRET, name: 'A', email: 'a@example.test' }),
    ).rejects.toThrow(ConflictException);
    expect(prisma.chatDemoInterest.create).not.toHaveBeenCalled();
  });

  it('lists only the demo’s own link conversations', async () => {
    prisma.chatDemoLink.findUnique.mockResolvedValue(null);
    await service.state('t9');
    expect(prisma.chatMessage.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tenantId: 't9',
          role: 'user',
          conversation: { tenantId: 't9', channel: 'demo_link' },
        },
      }),
    );
  });
});
