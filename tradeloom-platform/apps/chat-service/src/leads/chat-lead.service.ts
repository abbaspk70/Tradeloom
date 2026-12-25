import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { EmailOutbox, PrismaService, pageArgs, toPage } from '@app/shared';
import type {
  ChatLeadQuery,
  ChatLeadResponse,
  ChatWidgetLeadDto,
  UpdateChatLeadDto,
} from '@app/shared';
import type { WidgetShop } from '../widget/widget-access.service';

// The conversation in the shop's email: the latest messages (notification-service cuts to 20)
const EMAIL_MESSAGES = 20;
// A conversation has at most CHAT_CONVERSATION_MAX_MESSAGES visitor messages and as many
// answers; this bounds the read if that limit ever grows
const LEAD_MESSAGES = 100;

// What the Leads screen lists (never the tenant, the conversation id or a user id)
const leadListSelect = {
  id: true,
  name: true,
  email: true,
  phone: true,
  question: true,
  reason: true,
  status: true,
  statusChangedAt: true,
  createdAt: true,
} satisfies Prisma.ChatLeadSelect;

/**
 * The chat's leads (docs/design/chatbot.md § 8, § 9). The widget's contact form is stored
 * as a lead on its conversation, then an email goes to the shop's hand-off address (else
 * its business profile's), queued after the write commits. The shop's team lists them,
 * reads one with its conversation and sets its status. The lead's details are never logged.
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

  /** The shop's leads, newest first, optionally one status */
  async list(tenantId: string, query: ChatLeadQuery) {
    const where: Prisma.ChatLeadWhereInput = {
      tenantId,
      ...(query.status && { status: query.status }),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.chatLead.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        select: leadListSelect,
        ...pageArgs(query),
      }),
      this.prisma.chatLead.count({ where }),
    ]);
    return toPage(rows, total, query);
  }

  /** One lead with its conversation (404 when it is not the shop's) */
  async findOne(tenantId: string, id: string): Promise<ChatLeadResponse> {
    const lead = await this.prisma.chatLead.findFirst({
      where: { id, tenantId },
      select: {
        ...leadListSelect,
        conversationId: true,
        statusChangedBy: true,
      },
    });
    if (!lead) throw new NotFoundException('Lead not found');
    const [messages, changedBy] = await Promise.all([
      this.prisma.chatMessage.findMany({
        where: { tenantId, conversationId: lead.conversationId },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: LEAD_MESSAGES,
        select: {
          id: true,
          role: true,
          text: true,
          notAnswered: true,
          createdAt: true,
        },
      }),
      // Read-only: the team member's name (auth-service's table), within the shop
      lead.statusChangedBy
        ? this.prisma.user.findFirst({
            where: { id: lead.statusChangedBy, tenantId },
            select: { firstName: true, lastName: true },
          })
        : null,
    ]);
    return {
      id: lead.id,
      name: lead.name,
      email: lead.email,
      phone: lead.phone,
      question: lead.question,
      reason: lead.reason,
      status: lead.status,
      statusChangedAt: lead.statusChangedAt?.toISOString() ?? null,
      createdAt: lead.createdAt.toISOString(),
      statusChangedByName: changedBy
        ? `${changedBy.firstName} ${changedBy.lastName}`.trim()
        : null,
      messages: messages.map((message) => ({
        ...message,
        createdAt: message.createdAt.toISOString(),
      })),
    };
  }

  /** Sets the status; the change's time also keeps the lead from the daily deletion */
  async update(
    tenantId: string,
    id: string,
    userId: string,
    dto: UpdateChatLeadDto,
  ): Promise<ChatLeadResponse> {
    const { count } = await this.prisma.chatLead.updateMany({
      where: { id, tenantId },
      data: {
        status: dto.status,
        statusChangedAt: new Date(),
        statusChangedBy: userId,
      },
    });
    if (count === 0) throw new NotFoundException('Lead not found');
    this.logger.log({
      event: 'chat_lead_status',
      tenantId,
      leadId: id,
      status: dto.status,
    });
    return this.findOne(tenantId, id);
  }

  private async businessEmail(tenantId: string): Promise<string | null> {
    const profile = await this.prisma.businessProfile.findUnique({
      where: { tenantId },
      select: { email: true },
    });
    return profile?.email ?? null;
  }
}
