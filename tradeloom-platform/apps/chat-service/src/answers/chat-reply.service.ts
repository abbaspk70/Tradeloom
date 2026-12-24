import { randomUUID } from 'node:crypto';
import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import type { ChatChannel, ChatKnowledgeSource } from '@prisma/client';
import {
  CHAT_CONVERSATION_MAX_MESSAGES,
  PrismaService,
  chatAllowance,
  getErrorMessage,
} from '@app/shared';
import type {
  ChatLimit,
  ChatReplyResponse,
  ChatUsageResponse,
} from '@app/shared';
import { ChatSettingsService } from '../chat-settings.service';
import {
  CHAT_EFFORT,
  CHAT_MAX_TOKENS,
  CHAT_MODEL,
  HISTORY_MESSAGES,
  MAX_TOOL_ROUNDS,
  chatTools,
  factsText,
  systemPrompt,
} from './chat-prompt';
import type { PromptShop } from './chat-prompt';
import { ClaudeClient } from './claude-client';
import { KnowledgeSearch } from './knowledge-search';

type Usage = {
  inputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  outputTokens: number;
};

type Answer = {
  text: string | null;
  handOff: boolean;
  // The hand_off tool's reason, kept on the conversation for the lead
  handOffReason: string | null;
  notAnswered: boolean;
  model: string;
  usage: Usage;
};

type HistoryMessage = { role: 'user' | 'assistant'; text: string };

type Conversation = {
  id: string;
  channel: ChatChannel;
  messageCount: number;
  isNew: boolean;
};

const HAND_OFF_REASONS = new Set<string>([
  'not_in_facts',
  'visitor_asked',
  'booking',
  'other',
]);
const KINDS = new Set<string>(['service', 'location', 'business', 'trade_in']);

// A visitor typing fast is fine; a script is not (the gateway limits per IP as well)
export const WIDGET_MESSAGES_PER_MINUTE = 6;

// "2026-12" in UTC, the month usage is counted in
export const usageMonth = (at: Date = new Date()) =>
  at.toISOString().slice(0, 7);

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
    private readonly settings: ChatSettingsService,
    private readonly search: KnowledgeSearch,
    private readonly claude: ClaudeClient,
  ) {}

  async reply(
    tenantId: string,
    input: {
      channel: ChatChannel;
      conversationId?: string | null;
      message: string;
    },
  ): Promise<ChatReplyResponse> {
    const shop = await this.shop(tenantId);
    const conversation = await this.conversation(
      tenantId,
      input.channel,
      input.conversationId,
    );
    const limited = (limit: ChatLimit): ChatReplyResponse => ({
      conversationId: conversation.id,
      reply: null,
      handOff: true,
      limit,
    });
    if (conversation.messageCount >= CHAT_CONVERSATION_MAX_MESSAGES) {
      return limited('conversation');
    }
    if (input.channel === 'widget' && !conversation.isNew) {
      await this.refuseTooFast(tenantId, conversation.id);
    }
    if ((await this.monthMessages(tenantId)) >= chatAllowance(shop.features)) {
      // Kept, so the shop sees what was asked while its month was used up
      await this.save(tenantId, conversation, input.message, null);
      this.logger.log({ event: 'chat_allowance_used', tenantId });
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
    const answer = await this.answer(tenantId, shop.prompt, [
      ...historyMessages(history.reverse()),
      { role: 'user', content: input.message },
    ]);
    await this.save(tenantId, conversation, input.message, answer);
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
      handOff: answer.handOff,
      limit: null,
    };
  }

  /** This month's answered messages against the plan's allowance */
  async usage(tenantId: string): Promise<ChatUsageResponse> {
    const shop = await this.shop(tenantId);
    return {
      month: usageMonth(),
      messages: await this.monthMessages(tenantId),
      allowance: chatAllowance(shop.features),
    };
  }

  private async answer(
    tenantId: string,
    shop: PromptShop,
    messages: Anthropic.MessageParam[],
  ): Promise<Answer> {
    const system = systemPrompt(shop, new Date().toISOString().slice(0, 10));
    const tools = chatTools(shop.hasTradeIn);
    const usage: Usage = {
      inputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      outputTokens: 0,
    };
    let handOff = false;
    let handOffReason: string | null = null;
    let notAnswered = false;
    let model = CHAT_MODEL;
    for (let round = 0; ; round++) {
      const response = await this.callModel(tenantId, {
        model: CHAT_MODEL,
        max_tokens: CHAT_MAX_TOKENS,
        system: [
          { type: 'text', text: system, cache_control: { type: 'ephemeral' } },
        ],
        tools,
        output_config: { effort: CHAT_EFFORT },
        // The last round must answer with what it has
        ...(round >= MAX_TOOL_ROUNDS && { tool_choice: { type: 'none' } }),
        messages,
      });
      model = response.model;
      usage.inputTokens += response.usage.input_tokens;
      usage.cacheReadTokens += response.usage.cache_read_input_tokens ?? 0;
      usage.cacheWriteTokens += response.usage.cache_creation_input_tokens ?? 0;
      usage.outputTokens += response.usage.output_tokens;
      if (response.stop_reason === 'refusal') {
        return {
          text: null,
          handOff: true,
          handOffReason: 'other',
          notAnswered: true,
          model,
          usage,
        };
      }
      const calls = response.content.filter(
        (block): block is Anthropic.ToolUseBlock => block.type === 'tool_use',
      );
      if (response.stop_reason !== 'tool_use' || calls.length === 0) {
        const text = response.content
          .flatMap((block) => (block.type === 'text' ? [block.text] : []))
          .join('\n')
          .trim();
        return {
          text: text || null,
          handOff,
          handOffReason,
          notAnswered,
          model,
          usage,
        };
      }
      // Sent back unmodified, thinking blocks included
      messages.push({ role: 'assistant', content: response.content });
      const results: Anthropic.ToolResultBlockParam[] = [];
      for (const call of calls) {
        if (call.name === 'hand_off') {
          handOff = true;
          const reason = readInput(call.input).reason;
          handOffReason ??= HAND_OFF_REASONS.has(reason ?? '')
            ? reason!
            : 'other';
          notAnswered ||= reason === 'not_in_facts';
          results.push({
            type: 'tool_result',
            tool_use_id: call.id,
            content:
              'The contact form is shown below your reply. Tell the visitor briefly that they can use it.',
          });
        } else if (call.name === 'search_knowledge') {
          const input = readInput(call.input);
          const kind = KINDS.has(input.kind ?? '')
            ? (input.kind as ChatKnowledgeSource)
            : undefined;
          const facts = await this.search.search(
            tenantId,
            input.query ?? '',
            kind,
          );
          results.push({
            type: 'tool_result',
            tool_use_id: call.id,
            content: factsText(facts),
          });
        } else {
          results.push({
            type: 'tool_result',
            tool_use_id: call.id,
            content: `Unknown tool ${call.name}`,
            is_error: true,
          });
        }
      }
      messages.push({ role: 'user', content: results });
    }
  }

  private async callModel(
    tenantId: string,
    params: Anthropic.MessageCreateParamsNonStreaming,
  ): Promise<Anthropic.Message> {
    try {
      return await this.claude.create(params);
    } catch (error) {
      this.logger.warn({
        event: 'chat_model_failed',
        tenantId,
        status: apiStatus(error),
        error: getErrorMessage(error),
      });
      throw new ServiceUnavailableException(
        'The assistant cannot answer right now',
      );
    }
  }

  private async shop(tenantId: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: {
        name: true,
        features: true,
        businessProfile: { select: { name: true, website: true } },
      },
    });
    if (!tenant) throw new NotFoundException('Shop not found');
    if (!tenant.features.includes('chat')) {
      throw new ForbiddenException("The shop's plan does not include chat");
    }
    const settings = await this.settings.get(tenantId);
    const prompt: PromptShop = {
      shopName: tenant.businessProfile?.name ?? tenant.name,
      website: tenant.businessProfile?.website ?? null,
      botName: settings.botName,
      tone: settings.tone,
      hasTradeIn: tenant.features.includes('trade_in'),
    };
    return { features: tenant.features, prompt };
  }

  private async conversation(
    tenantId: string,
    channel: ChatChannel,
    conversationId?: string | null,
  ): Promise<Conversation> {
    // A new one is written with its first messages, so a failed answer leaves nothing
    if (!conversationId) {
      return { id: randomUUID(), channel, messageCount: 0, isNew: true };
    }
    const existing = await this.prisma.chatConversation.findFirst({
      where: { id: conversationId, tenantId, channel },
      select: { id: true, messageCount: true },
    });
    if (!existing) throw new NotFoundException('Conversation not found');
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
        'Too many messages; wait a moment',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  private async monthMessages(tenantId: string): Promise<number> {
    const total = await this.prisma.chatUsage.aggregate({
      where: { tenantId, month: usageMonth() },
      _sum: { messages: true },
    });
    return total._sum.messages ?? 0;
  }

  /** The visitor's message and the answer, the conversation's counts and the month's usage */
  private async save(
    tenantId: string,
    conversation: Conversation,
    message: string,
    answer: Answer | null,
  ): Promise<void> {
    const now = new Date();
    const conversationId = conversation.id;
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
      if (answer?.text) {
        await tx.chatMessage.create({
          data: {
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
  }
}

// A tool call's input, read defensively: the model's JSON is not trusted
function readInput(input: unknown): {
  query?: string;
  kind?: string;
  reason?: string;
} {
  if (!input || typeof input !== 'object') return {};
  const record = input as Record<string, unknown>;
  const text = (value: unknown) =>
    typeof value === 'string' ? value : undefined;
  return {
    query: text(record.query),
    kind: text(record.kind),
    reason: text(record.reason),
  };
}

// The API's HTTP status of a failed call (429, 529, …), for the log
function apiStatus(error: unknown): number | undefined {
  if (!(error instanceof Anthropic.APIError)) return undefined;
  const status: unknown = (error as { status?: unknown }).status;
  return typeof status === 'number' ? status : undefined;
}
