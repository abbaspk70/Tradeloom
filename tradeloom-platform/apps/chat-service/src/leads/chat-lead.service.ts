import { createHash } from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  EmailOutbox,
  PrismaService,
  pageArgs,
  shopDate,
  toPage,
  apiError,
} from '@app/shared';
import type {
  ChatLeadQuery,
  ChatLeadStatus,
  ChatLeadResponse,
  ChatWidgetLeadDto,
  ChatWidgetLocation,
  ConfirmChatBookingDto,
  UpdateChatLeadDto,
} from '@app/shared';
import type { WidgetShop } from '../widget/widget-access.service';
import { conversationMessages } from '../conversations/conversation-messages';
import { countMonth } from '../usage/chat-month';

// The conversation in the shop's email: the latest messages (notification-service cuts to 20)
const EMAIL_MESSAGES = 20;

// What the Leads screen lists (never the tenant, the conversation id or a user id)
const leadListSelect = {
  id: true,
  name: true,
  email: true,
  phone: true,
  question: true,
  preferredTime: true,
  bookedTime: true,
  bookedAt: true,
  locationId: true,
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
      select: { id: true, handedOff: true, handOffReason: true },
    });
    if (!conversation)
      throw new NotFoundException(apiError('conversationNotFound'));
    const location = dto.locationId
      ? await this.location(tenantId, dto.locationId, 'visitor')
      : null;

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
          preferredTime: dto.preferredTime || null,
          locationId: location?.id ?? null,
          reason: conversation.handOffReason,
        },
        select: { id: true },
      });
      // A lead keeps its conversation as long as the newest of the two (retention)
      await tx.chatConversation.updateMany({
        where: { id: conversation.id, tenantId },
        data: { handedOff: true, lastMessageAt: now },
      });
      await countMonth(
        tx,
        tenantId,
        { leads: 1, handedOff: conversation.handedOff ? 0 : 1 },
        now,
      );
      return created;
    });
    this.logger.log({ event: 'chat_lead_created', tenantId, leadId: lead.id });

    await this.emailShop(tenantId, settings.handOffEmail, lead.id, {
      ...dto,
      location: location?.name ?? null,
    });
    if (settings.visitorCopy && dto.email) {
      await this.outbox.queue({
        tenantId,
        kind: 'chat_lead_received',
        to: dto.email,
        data: {},
        ref: { resourceType: 'chat_lead', resourceId: lead.id },
        onceKey: visitorCopyKey(tenantId, dto.email, now),
      });
    }
    return { success: true };
  }

  /** The shop's email with the contact details and the conversation */
  private async emailShop(
    tenantId: string,
    handOffEmail: string | null,
    leadId: string,
    dto: ChatWidgetLeadDto & { location: string | null },
  ): Promise<void> {
    const to = handOffEmail ?? (await this.businessEmail(tenantId));
    if (!to) {
      this.logger.warn({ event: 'chat_lead_no_address', tenantId, leadId });
      return;
    }
    const messages = await this.prisma.chatMessage.findMany({
      where: { tenantId, conversationId: dto.conversationId },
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
        preferredTime: dto.preferredTime || null,
        location: dto.location,
        conversation: messages.reverse(),
        leadId,
      },
      ref: { resourceType: 'chat_lead', resourceId: leadId },
    });
  }

  /** The shop's leads, newest first, optionally one status and one location */
  async list(tenantId: string, query: ChatLeadQuery) {
    const where: Prisma.ChatLeadWhereInput = {
      tenantId,
      ...(query.status && { status: query.status }),
      ...(query.locationId && { locationId: query.locationId }),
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
    if (!lead) throw new NotFoundException(apiError('leadNotFound'));
    const [messages, changedBy] = await Promise.all([
      conversationMessages(this.prisma, tenantId, lead.conversationId),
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
      preferredTime: lead.preferredTime,
      bookedTime: lead.bookedTime,
      bookedAt: lead.bookedAt?.toISOString() ?? null,
      locationId: lead.locationId,
      reason: lead.reason,
      status: lead.status,
      statusChangedAt: lead.statusChangedAt?.toISOString() ?? null,
      createdAt: lead.createdAt.toISOString(),
      statusChangedByName: changedBy
        ? `${changedBy.firstName} ${changedBy.lastName}`.trim()
        : null,
      messages,
    };
  }

  /** Sets the status; the change's time also keeps the lead from the daily deletion. The first
   * "contacted" is counted in the month's statistics */
  async update(
    tenantId: string,
    id: string,
    userId: string,
    dto: UpdateChatLeadDto,
  ): Promise<ChatLeadResponse> {
    await this.changeStatus(tenantId, id, userId, { status: dto.status });
    this.logger.log({
      event: 'chat_lead_status',
      tenantId,
      leadId: id,
      status: dto.status,
    });
    return this.findOne(tenantId, id);
  }

  /**
   * Confirm booking (docs/design/chatbot.md step 5c): the agreed time on the lead, status
   * booked (a booking is also a contact, counted like one), then, when asked, the visitor's
   * confirmation email after the write commits. Again with another time: the new one is
   * kept and sent. Neither the time nor the note is logged
   */
  async book(
    tenantId: string,
    id: string,
    userId: string,
    dto: ConfirmChatBookingDto,
  ): Promise<ChatLeadResponse> {
    const lead = await this.prisma.chatLead.findFirst({
      where: { id, tenantId },
      select: { id: true, email: true, locationId: true },
    });
    if (!lead) throw new NotFoundException(apiError('leadNotFound'));
    if (dto.emailVisitor && !lead.email) {
      throw new BadRequestException(apiError('leadHasNoEmail'));
    }
    // Left out: the lead's own location; null: none
    const locationId =
      dto.locationId === undefined ? lead.locationId : dto.locationId;
    const location = locationId
      ? await this.location(tenantId, locationId, 'shop')
      : null;
    const now = new Date();
    await this.changeStatus(tenantId, id, userId, {
      status: 'booked',
      bookedTime: dto.time,
      bookedAt: now,
      locationId: location?.id ?? null,
    });
    if (dto.emailVisitor && lead.email) {
      await this.outbox.queue({
        tenantId,
        kind: 'chat_booking_confirmed',
        to: lead.email,
        data: {
          bookedTime: dto.time,
          note: dto.note || null,
          address: location && locationAddress(location),
        },
        ref: { resourceType: 'chat_lead', resourceId: lead.id },
      });
    }
    this.logger.log({
      event: 'chat_lead_booked',
      tenantId,
      leadId: id,
      emailed: dto.emailVisitor,
    });
    return this.findOne(tenantId, id);
  }

  /** The status write, scoped to the shop; the first contact (or booking) counted once */
  private async changeStatus(
    tenantId: string,
    id: string,
    userId: string,
    data: Pick<
      Prisma.ChatLeadUncheckedUpdateManyInput,
      'status' | 'bookedTime' | 'bookedAt' | 'locationId'
    > & { status: ChatLeadStatus },
  ): Promise<void> {
    const now = new Date();
    const count = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.chatLead.updateMany({
        where: { id, tenantId },
        data: { ...data, statusChangedAt: now, statusChangedBy: userId },
      });
      if (
        updated.count === 1 &&
        (data.status === 'contacted' || data.status === 'booked')
      ) {
        // Counted once per lead, also when it goes back to new and is contacted again
        const first = await tx.chatLead.updateMany({
          where: { id, tenantId, contactedAt: null },
          data: { contactedAt: now },
        });
        await countMonth(tx, tenantId, { leadsContacted: first.count }, now);
      }
      return updated.count;
    });
    if (count === 0) throw new NotFoundException(apiError('leadNotFound'));
  }

  /** The contact form's choice: the shop's active locations, in its list's order */
  formLocations(tenantId: string): Promise<ChatWidgetLocation[]> {
    return this.prisma.shopLocation.findMany({
      where: { tenantId, isActive: true },
      orderBy: [{ position: 'desc' }, { id: 'asc' }],
      select: { id: true, name: true },
    });
  }

  /**
   * One of the shop's locations (400 otherwise). A visitor chooses only an active one; the
   * shop may book at any of its own, also one not shown on the website
   */
  private async location(
    tenantId: string,
    id: string,
    chosenBy: 'visitor' | 'shop',
  ) {
    const location = await this.prisma.shopLocation.findFirst({
      where: {
        id,
        tenantId,
        ...(chosenBy === 'visitor' && { isActive: true }),
      },
      select: locationSelect,
    });
    if (!location) throw new BadRequestException(apiError('unknownLocation'));
    return location;
  }

  private async businessEmail(tenantId: string): Promise<string | null> {
    const profile = await this.prisma.businessProfile.findUnique({
      where: { tenantId },
      select: { email: true },
    });
    return profile?.email ?? null;
  }
}

const locationSelect = {
  id: true,
  name: true,
  street: true,
  postalCode: true,
  city: true,
} satisfies Prisma.ShopLocationSelect;

/** A location in an email, one line each, as notification-service writes the shop's first */
export function locationAddress(
  location: Prisma.ShopLocationGetPayload<{ select: typeof locationSelect }>,
): string {
  return [
    location.name,
    location.street,
    `${location.postalCode} ${location.city}`,
  ].join('\n');
}

/**
 * The visitor's copy goes to one address at most once a day per shop: anyone can type someone
 * else's address into the form. The key holds a hash, never the address (the email log keeps it)
 */
export function visitorCopyKey(
  tenantId: string,
  email: string,
  now: Date,
): string {
  const address = createHash('sha256')
    .update(`${tenantId}:${email.trim().toLowerCase()}`)
    .digest('hex')
    .slice(0, 32);
  return `chat_lead_received:${address}:${shopDate(now)}`;
}
