import type { EmailOutbox, PrismaService } from '@app/shared';
import { DEFAULT_CHAT_SETTINGS } from '../chat-settings.service';
import { ChatLeadService } from './chat-lead.service';

describe('ChatLeadService', () => {
  const tx = {
    chatLead: { create: jest.fn() },
    chatConversation: { updateMany: jest.fn() },
  };
  const prisma = {
    chatConversation: { findFirst: jest.fn() },
    chatMessage: { findMany: jest.fn() },
    businessProfile: { findUnique: jest.fn() },
    $transaction: jest.fn((fn: (client: typeof tx) => Promise<unknown>) =>
      fn(tx),
    ),
  };
  const outbox = { queue: jest.fn() };
  const service = new ChatLeadService(
    prisma as unknown as PrismaService,
    outbox as unknown as EmailOutbox,
  );
  const shop = { tenantId: 't1', settings: DEFAULT_CHAT_SETTINGS };
  const dto = {
    key: 'tl_chat_key',
    conversationId: 'c1',
    name: 'Ada',
    email: 'ada@example.test',
    question: 'Lagar ni tvättmaskiner?',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.chatConversation.findFirst.mockResolvedValue({
      id: 'c1',
      handOffReason: 'not_in_facts',
    });
    tx.chatLead.create.mockResolvedValue({ id: 'l1' });
    prisma.chatMessage.findMany.mockResolvedValue([
      { role: 'assistant', text: 'Fråga butiken.' },
      { role: 'user', text: 'Lagar ni tvättmaskiner?' },
    ]);
    prisma.businessProfile.findUnique.mockResolvedValue({
      email: 'shop@example.test',
    });
  });

  it('stores the lead on its widget conversation, then emails the shop the conversation in order', async () => {
    await expect(service.create(shop, dto)).resolves.toEqual({ success: true });
    expect(prisma.chatConversation.findFirst).toHaveBeenCalledWith({
      where: { id: 'c1', tenantId: 't1', channel: 'widget' },
      select: { id: true, handOffReason: true },
    });
    expect(tx.chatLead.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          tenantId: 't1',
          conversationId: 'c1',
          phone: null,
          reason: 'not_in_facts',
        }) as unknown,
      }),
    );
    expect(tx.chatConversation.updateMany).toHaveBeenCalledWith({
      where: { id: 'c1', tenantId: 't1' },
      data: expect.objectContaining({ handedOff: true }) as unknown,
    });
    expect(outbox.queue).toHaveBeenCalledWith({
      tenantId: 't1',
      kind: 'chat_lead_alert',
      to: 'shop@example.test',
      data: {
        name: 'Ada',
        email: 'ada@example.test',
        phone: null,
        question: dto.question,
        conversation: [
          { role: 'user', text: 'Lagar ni tvättmaskiner?' },
          { role: 'assistant', text: 'Fråga butiken.' },
        ],
      },
      ref: { resourceType: 'chat_lead', resourceId: 'l1' },
    });
  });

  it('prefers the chat’s hand-off address', async () => {
    await service.create(
      {
        ...shop,
        settings: {
          ...DEFAULT_CHAT_SETTINGS,
          handOffEmail: 'chat@example.test',
        },
      },
      dto,
    );
    expect(outbox.queue).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'chat@example.test' }),
    );
    expect(prisma.businessProfile.findUnique).not.toHaveBeenCalled();
  });

  it('keeps the lead without an address to email', async () => {
    prisma.businessProfile.findUnique.mockResolvedValue(null);
    await expect(service.create(shop, dto)).resolves.toEqual({ success: true });
    expect(tx.chatLead.create).toHaveBeenCalled();
    expect(outbox.queue).not.toHaveBeenCalled();
  });

  it('refuses another shop’s or a Try it conversation (404) and stores nothing', async () => {
    prisma.chatConversation.findFirst.mockResolvedValue(null);
    await expect(service.create(shop, dto)).rejects.toMatchObject({
      status: 404,
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
