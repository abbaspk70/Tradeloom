import { randomUUID } from 'node:crypto';
import {
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type Anthropic from '@anthropic-ai/sdk';
import type { ChatChannel } from '@prisma/client';
import {
  CHAT_CONVERSATION_MAX_MESSAGES,
  PrismaService,
  apiError,
} from '@app/shared';
import type {
  ChatLimit,
  ChatReplyResponse,
  ChatUsageResponse,
} from '@app/shared';
import { HISTORY_MESSAGES } from './chat-prompt';
import { ChatAnswerService } from './chat-answer.service';
import type { Answer } from './chat-answer.service';
import { ChatUsageAlerts } from '../usage/chat-usage-alerts.service';
import { countMonth, monthMessages, usageMonth } from '../usage/chat-month';

type HistoryMessage = { role: 'user' | 'assistant'; text: string };

type Conversation = {
  id: string;
  channel: ChatChannel;
  messageCount: number;
  handedOff: boolean;
  isNew: boolean;
};

// A visitor typing fast is fine; a script is not (the gateway limits per IP as well)
export const WIDGET_MESSAGES_PER_MINUTE = 6;

/**
 * Earlier messages as the model gets them: plain text only (no thinking blocks, so
 * nothing replayed can be bound to an older request), starting with the visitor and
 * alternating (a message left unanswered joins the next one).
 */
export function historyMessages(
  rows: HistoryMessage[],
): Anthropic.MessageParam[] {
  const merged: HistoryMessage[] = [];
  for (const row of rows) {
    const last = merged[merged.length - 1];
    if (!last && row.role === 'assistant') continue;
    if (last?.role === row.role) last.text = `${last.text}\n\n${row.text}`;
    else merged.push({ ...row });
  }
  return merged.map((row) => ({ role: row.role, content: row.text }));
}

/**
 * A visitor's message answered (docs/design/chatbot.md § 4): the conversation, the limits,
 * the Claude API with the shop's tools, then the messages and the month's usage stored.
 * Every tool reads only the payload's shop; the model never sees a tenant id.
 */
@Injectable()
export class ChatReplyService {
  private readonly logger = new Logger(ChatReplyService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly answers: ChatAnswerService,
    private readonly alerts: ChatUsageAlerts,
  ) {}

  async reply(
    tenantId: string,
    input: {
      channel: ChatChannel;
      conversationId?: string | null;
      message: string;
    },
  ): Promise<ChatReplyResponse> {
    const shop = await this.answers.shop(tenantId);
    const conversation = await this.conversation(
      tenantId,
      input.channel,
      input.conversationId,
    );
    const limited = (limit: ChatLimit): ChatReplyResponse => ({
      conversationId: conversation.id,
      reply: null,
      messageId: null,
      handOff: true,
      booking: false,
      limit,
    });
    if (conversation.messageCount >= CHAT_CONVERSATION_MAX_MESSAGES) {
      return limited('conversation');
    }
    // Public channels (the widget, a demo's link); Try it is a signed-in person's own testing
    if (input.channel !== 'try' && !conversation.isNew) {
      await this.refuseTooFast(tenantId, conversation.id);
    }
    const allowance = shop.allowance;
    if ((await monthMessages(this.prisma, tenantId)) >= allowance) {
      // Kept, so the shop sees what was asked while its month was used up
      await this.save(tenantId, conversation, input.message, null);
      this.logger.log({ event: 'chat_allowance_used', tenantId });
      // Also when the plan shrank below what the month already used
      await this.alerts.check(tenantId, shop.prompt.shopName, allowance);
      return limited('allowance');
    }
    const history = conversation.isNew
      ? []
      : await this.prisma.chatMessage.findMany({
          where: { tenantId, conversationId: conversation.id },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: HISTORY_MESSAGES,
          select: { role: true, text: true },
        });
    const answer = await this.answers.answer(tenantId, shop.prompt, [
      ...historyMessages(history.reverse()),
      { role: 'user', content: input.message },
    ]);
    const messageId = await this.save(
      tenantId,
      conversation,
      input.message,
      answer,
    );
    await this.alerts.check(tenantId, shop.prompt.shopName, allowance);
    this.logger.log({
      event: 'chat_answered',
      tenantId,
      channel: input.channel,
      handOff: answer.handOff,
      notAnswered: answer.notAnswered,
      model: answer.model,
      ...answer.usage,
    });
    return {
      conversationId: conversation.id,
      reply: answer.text,
      messageId,
      handOff: answer.handOff,
      booking: answer.handOffReason === 'booking',
      limit: null,
    };
  }

  /**
   * The shop's plan ended (billing.md § 5): the message is kept and the visitor offered the
   * contact form, as when the month's messages are used up. Never the Claude API, never
   * counted against an allowance.
   */
  async takeOnly(
    tenantId: string,
    input: { conversationId?: string | null; message: string },
  ): Promise<ChatReplyResponse> {
    const conversation = await this.conversation(
      tenantId,
      'widget',
      input.conversationId,
    );
    const reply = (limit: ChatLimit): ChatReplyResponse => ({
      conversationId: conversation.id,
      reply: null,
      messageId: null,
      handOff: true,
      booking: false,
      limit,
    });
    if (conversation.messageCount >= CHAT_CONVERSATION_MAX_MESSAGES) {
      return reply('conversation');
    }
    if (!conversation.isNew)
      await this.refuseTooFast(tenantId, conversation.id);
    await this.save(tenantId, conversation, input.message, null);
    this.logger.log({ event: 'chat_contact_only', tenantId });
    return reply('allowance');
  }

  /** This month's answered messages against the plan's allowance */
  async usage(tenantId: string): Promise<ChatUsageResponse> {
    const shop = await this.answers.shop(tenantId);
    return {
      month: usageMonth(),
      messages: await monthMessages(this.prisma, tenantId),
      allowance: shop.allowance,
    };
  }

  private async conversation(
    tenantId: string,
    channel: ChatChannel,
    conversationId?: string | null,
  ): Promise<Conversation> {
    // A new one is written with its first messages, so a failed answer leaves nothing
    if (!conversationId) {
      return {
        id: randomUUID(),
        channel,
        messageCount: 0,
        handedOff: false,
        isNew: true,
      };
    }
    const existing = await this.prisma.chatConversation.findFirst({
      where: { id: conversationId, tenantId, channel },
      select: { id: true, messageCount: true, handedOff: true },
    });
    if (!existing)
      throw new NotFoundException(apiError('conversationNotFound'));
    return { ...existing, channel, isNew: false };
  }

  /** 429 when the visitor sent WIDGET_MESSAGES_PER_MINUTE in the last minute */
  private async refuseTooFast(
    tenantId: string,
    conversationId: string,
  ): Promise<void> {
    const recent = await this.prisma.chatMessage.count({
      where: {
        tenantId,
        conversationId,
        role: 'user',
        createdAt: { gt: new Date(Date.now() - 60_000) },
      },
    });
    if (recent >= WIDGET_MESSAGES_PER_MINUTE) {
      throw new HttpException(
        apiError('tooManyMessages'),
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  /**
   * The visitor's message and the answer, the conversation's counts and the month's
   * usage; returns the answer's id (for the visitor's thumbs), null without one
   */
  private async save(
    tenantId: string,
    conversation: Conversation,
    message: string,
    answer: Answer | null,
  ): Promise<string | null> {
    const now = new Date();
    const conversationId = conversation.id;
    const answerId = answer?.text ? randomUUID() : null;
    await this.prisma.$transaction(async (tx) => {
      if (conversation.isNew) {
        await tx.chatConversation.create({
          data: {
            id: conversationId,
            tenantId,
            channel: conversation.channel,
            createdAt: now,
            lastMessageAt: now,
          },
        });
      }
      await tx.chatMessage.create({
        data: {
          tenantId,
          conversationId,
          role: 'user',
          text: message,
          createdAt: now,
        },
      });
      if (answer?.text && answerId) {
        await tx.chatMessage.create({
          data: {
            id: answerId,
            tenantId,
            conversationId,
            role: 'assistant',
            text: answer.text,
            notAnswered: answer.notAnswered,
            // After the visitor's, also when both are written at once
            createdAt: new Date(now.getTime() + 1),
          },
        });
      }
      await tx.chatConversation.updateMany({
        where: { id: conversationId, tenantId },
        data: {
          messageCount: { increment: 1 },
          lastMessageAt: now,
          ...(answer?.handOff && {
            handedOff: true,
            handOffReason: answer.handOffReason,
          }),
        },
      });
      // The website's statistics (Try it is the admins' own testing)
      if (conversation.channel === 'widget') {
        await countMonth(
          tx,
          tenantId,
          {
            conversations: conversation.isNew ? 1 : 0,
            notAnswered: answer?.notAnswered ? 1 : 0,
            handedOff: answer?.handOff && !conversation.handedOff ? 1 : 0,
            overAllowance: answer ? 0 : 1,
          },
          now,
        );
      }
      if (answer) {
        const counts = {
          messages: 1,
          inputTokens: answer.usage.inputTokens,
          cacheReadTokens: answer.usage.cacheReadTokens,
          cacheWriteTokens: answer.usage.cacheWriteTokens,
          outputTokens: answer.usage.outputTokens,
        };
        await tx.chatUsage.upsert({
          where: {
            tenantId_month_model: {
              tenantId,
              month: usageMonth(now),
              model: answer.model,
            },
          },
          create: {
            tenantId,
            month: usageMonth(now),
            model: answer.model,
            ...counts,
          },
          update: {
            messages: { increment: 1 },
            inputTokens: { increment: counts.inputTokens },
            cacheReadTokens: { increment: counts.cacheReadTokens },
            cacheWriteTokens: { increment: counts.cacheWriteTokens },
            outputTokens: { increment: counts.outputTokens },
          },
        });
      }
    });
    return answerId;
  }
}
