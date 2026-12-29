import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  MAX_LIST_RESULTS,
  PrismaService,
  capped,
  pageArgs,
  toPage,
  apiError,
} from '@app/shared';
import type {
  ChatConversationListItem,
  ChatConversationQuery,
  ChatConversationResponse,
  ChatUnansweredQuestion,
  ChatUnansweredResponse,
} from '@app/shared';
import { conversationMessages } from './conversation-messages';
import { groupUnanswered } from './unanswered-groups';

// What a conversation's line shows: never the tenant or the visitor's other messages
const conversationListSelect = {
  id: true,
  messageCount: true,
  handedOff: true,
  handOffReason: true,
  createdAt: true,
  lastMessageAt: true,
  messages: {
    where: { role: 'user' },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take: 1,
    select: { text: true },
  },
  leads: {
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    take: 1,
    select: { id: true, name: true, status: true },
  },
  _count: { select: { messages: { where: { notAnswered: true } } } },
} satisfies Prisma.ChatConversationSelect;

type ConversationRow = Prisma.ChatConversationGetPayload<{
  select: typeof conversationListSelect;
}>;

/**
 * The website's conversations as the shop's admins read them (docs/design/chatbot.md, the shop's screens):
 * the list (newest message first, not answered or handed off), one conversation, and the
 * questions the bot could not answer, grouped, and deleting one for a privacy request. Try it
 * conversations are the admins' own tests and are left out.
 */
@Injectable()
export class ChatConversationService {
  private readonly logger = new Logger(ChatConversationService.name);

  constructor(private readonly prisma: PrismaService) {}

  async list(tenantId: string, query: ChatConversationQuery) {
    const where: Prisma.ChatConversationWhereInput = {
      tenantId,
      channel: 'widget',
      ...(query.filter === 'handed_off' && { handedOff: true }),
      ...(query.filter === 'not_answered' && {
        messages: { some: { notAnswered: true } },
      }),
      ...(query.filter === 'disliked' && {
        messages: { some: { feedback: 'down' } },
      }),
      ...(query.search && { OR: searchMatches(query.search) }),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.chatConversation.findMany({
        where,
        orderBy: [{ lastMessageAt: 'desc' }, { id: 'asc' }],
        select: conversationListSelect,
        ...pageArgs(query),
      }),
      this.prisma.chatConversation.count({ where }),
    ]);
    return toPage(rows.map(toListItem), total, query);
  }

  /** One website conversation (404 when it is not the shop's) */
  async findOne(
    tenantId: string,
    id: string,
  ): Promise<ChatConversationResponse> {
    const row = await this.prisma.chatConversation.findFirst({
      where: { id, tenantId, channel: 'widget' },
      select: conversationListSelect,
    });
    if (!row) throw new NotFoundException(apiError('conversationNotFound'));
    return {
      ...toListItem(row),
      messages: await conversationMessages(this.prisma, tenantId, id),
    };
  }

  /**
   * A visitor's request to be forgotten (GDPR): the conversation goes with its messages and its
   * contact form (database cascade), so its unanswered questions go too. The month's statistics
   * stay: they are numbers without text. Logged without any of the visitor's text.
   */
  async delete(tenantId: string, id: string, userId: string) {
    const { count } = await this.prisma.chatConversation.deleteMany({
      where: { id, tenantId, channel: 'widget' },
    });
    if (count === 0)
      throw new NotFoundException(apiError('conversationNotFound'));
    this.logger.log({
      event: 'chat_conversation_deleted',
      tenantId,
      conversationId: id,
      userId,
    });
    return { success: true };
  }

  /** Each not-answered answer's question: the visitor's message just before it */
  async unanswered(tenantId: string): Promise<ChatUnansweredResponse> {
    const rows = await this.prisma.$queryRaw<
      Array<{ text: string; askedAt: Date; conversationId: string }>
    >`
      SELECT q.text, q."createdAt" AS "askedAt", a."conversationId"
      FROM "ChatMessage" a
      JOIN "ChatConversation" c
        ON c.id = a."conversationId" AND c."tenantId" = ${tenantId} AND c.channel = 'widget'
      JOIN LATERAL (
        SELECT u.text, u."createdAt" FROM "ChatMessage" u
        WHERE u."conversationId" = a."conversationId" AND u."tenantId" = ${tenantId}
          AND u.role = 'user' AND u."createdAt" <= a."createdAt"
        ORDER BY u."createdAt" DESC, u.id
        LIMIT 1
      ) q ON true
      WHERE a."tenantId" = ${tenantId} AND a.role = 'assistant' AND a."notAnswered"
      ORDER BY a."createdAt" DESC, a.id
      LIMIT ${MAX_LIST_RESULTS}`;
    const questions: ChatUnansweredQuestion[] = capped(
      rows,
      'chatConversation.unanswered',
    ).map((row) => ({
      text: row.text,
      askedAt: row.askedAt.toISOString(),
      conversationId: row.conversationId,
    }));
    return { questions: questions.length, groups: groupUnanswered(questions) };
  }
}

/** A message's text, or the contact form's name, email or phone, containing the search (any case) */
function searchMatches(search: string): Prisma.ChatConversationWhereInput[] {
  const contains = { contains: search, mode: 'insensitive' as const };
  return [
    { messages: { some: { text: contains } } },
    {
      leads: {
        some: {
          OR: [{ name: contains }, { email: contains }, { phone: contains }],
        },
      },
    },
  ];
}

function toListItem(row: ConversationRow): ChatConversationListItem {
  return {
    id: row.id,
    messageCount: row.messageCount,
    handedOff: row.handedOff,
    handOffReason: row.handOffReason,
    createdAt: row.createdAt.toISOString(),
    lastMessageAt: row.lastMessageAt.toISOString(),
    firstMessage: row.messages[0]?.text ?? null,
    notAnsweredCount: row._count.messages,
    lead: row.leads[0] ?? null,
  };
}
