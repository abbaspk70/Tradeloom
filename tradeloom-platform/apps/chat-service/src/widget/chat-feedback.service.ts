import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '@app/shared';
import type { ChatWidgetFeedbackDto } from '@app/shared';

/**
 * A visitor's thumbs up or down on one of the bot's answers in the widget
 * (docs/design/chatbot.md § 5): kept on the answer, shown on the Conversations screen
 * and found by its "Thumbs down" filter. Only an answer of a website conversation of the
 * key's shop; anything else is the same 404.
 */
@Injectable()
export class ChatFeedbackService {
  private readonly logger = new Logger(ChatFeedbackService.name);

  constructor(private readonly prisma: PrismaService) {}

  async give(
    tenantId: string,
    dto: ChatWidgetFeedbackDto,
    now: Date = new Date(),
  ): Promise<{ success: true }> {
    const { count } = await this.prisma.chatMessage.updateMany({
      where: {
        id: dto.messageId,
        tenantId,
        conversationId: dto.conversationId,
        role: 'assistant',
        conversation: { tenantId, channel: 'widget' },
      },
      data: {
        feedback: dto.feedback,
        feedbackAt: dto.feedback ? now : null,
      },
    });
    if (count === 0) throw new NotFoundException('Answer not found');
    this.logger.log({
      event: 'chat_feedback',
      tenantId,
      messageId: dto.messageId,
      feedback: dto.feedback,
    });
    return { success: true };
  }
}
