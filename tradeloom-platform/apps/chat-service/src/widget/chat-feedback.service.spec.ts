import { NotFoundException } from '@nestjs/common';
import type { PrismaService } from '@app/shared';
import { ChatFeedbackService } from './chat-feedback.service';

const TENANT = '11111111-1111-4111-8111-111111111111';
const dto = {
  key: 'tl_chat_aaaaaaaaaaaaaaaaaaaaaaaa',
  conversationId: '22222222-2222-4222-8222-222222222222',
  messageId: '33333333-3333-4333-8333-333333333333',
  feedback: 'down' as const,
};
const NOW = new Date('2026-12-26T12:00:00Z');

const setup = (count = 1) => {
  const updateMany = jest.fn().mockResolvedValue({ count });
  const service = new ChatFeedbackService({
    chatMessage: { updateMany },
  } as unknown as PrismaService);
  return { service, updateMany };
};

describe('ChatFeedbackService', () => {
  it("stores the thumbs on an answer of the shop's own website conversation", async () => {
    const { service, updateMany } = setup();
    await expect(service.give(TENANT, dto, NOW)).resolves.toEqual({
      success: true,
    });
    expect(updateMany).toHaveBeenCalledWith({
      where: {
        id: dto.messageId,
        tenantId: TENANT,
        conversationId: dto.conversationId,
        role: 'assistant',
        conversation: { tenantId: TENANT, channel: 'widget' },
      },
      data: { feedback: 'down', feedbackAt: NOW },
    });
  });

  it('takes the thumbs back with null', async () => {
    const { service, updateMany } = setup();
    await service.give(TENANT, { ...dto, feedback: null }, NOW);
    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { feedback: null, feedbackAt: null },
      }),
    );
  });

  it("is a 404 for anything else (another shop's, a visitor's own message, Try it)", async () => {
    const { service } = setup(0);
    await expect(service.give(TENANT, dto, NOW)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
