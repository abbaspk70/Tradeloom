import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { EmailOutbox, PrismaService } from '@app/shared';
import type { ChatWidgetLeadDto } from '@app/shared';
import type { WidgetShop } from './widget-access.service';

// The conversation in the shop's email: the latest messages (notification-service cuts to 20)
const EMAIL_MESSAGES = 20;

/**
 * The chat's contact form (docs/design/chatbot.md § 8, § 9): stored as a lead on its
 * conversation, then an email to the shop's hand-off address (else its business
 * profile's), queued after the write commits. The lead's details are never logged.
 */
@Injectable()
export class ChatLeadService {
  private readonly logger = new Logger(ChatLeadService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: EmailOutbox,
  ) {}

  async create(
    { tenantId, settings }: WidgetShop,
    dto: ChatWidgetLeadDto,
  ): Promise<{ success: true }> {
    const conversation = await this.prisma.chatConversation.findFirst({
      where: { id: dto.conversationId, tenantId, channel: 'widget' },
      select: { id: true, handOffReason: true },
    });
    if (!conversation) throw new NotFoundException('Conversation not found');

    const now = new Date();
    const lead = await this.prisma.$transaction(async (tx) => {
      const created = await tx.chatLead.create({
        data: {
          tenantId,
          conversationId: conversation.id,
          name: dto.name,
          email: dto.email ?? null,
          phone: dto.phone ?? null,
          question: dto.question,
          reason: conversation.handOffReason,
        },
        select: { id: true },
      });
      // A lead keeps its conversation as long as the newest of the two (retention)
      await tx.chatConversation.updateMany({
        where: { id: conversation.id, tenantId },
        data: { handedOff: true, lastMessageAt: now },
      });
      return created;
    });
    this.logger.log({ event: 'chat_lead_created', tenantId, leadId: lead.id });

    const to = settings.handOffEmail ?? (await this.businessEmail(tenantId));
    if (!to) {
      this.logger.warn({
        event: 'chat_lead_no_address',
        tenantId,
        leadId: lead.id,
      });
      return { success: true };
    }
    const messages = await this.prisma.chatMessage.findMany({
      where: { tenantId, conversationId: conversation.id },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: EMAIL_MESSAGES,
      select: { role: true, text: true },
    });
    await this.outbox.queue({
      tenantId,
      kind: 'chat_lead_alert',
      to,
      data: {
        name: dto.name,
        email: dto.email ?? null,
        phone: dto.phone ?? null,
        question: dto.question,
        conversation: messages.reverse(),
      },
      ref: { resourceType: 'chat_lead', resourceId: lead.id },
    });
    return { success: true };
  }

  private async businessEmail(tenantId: string): Promise<string | null> {
    const profile = await this.prisma.businessProfile.findUnique({
      where: { tenantId },
      select: { email: true },
    });
    return profile?.email ?? null;
  }
}
