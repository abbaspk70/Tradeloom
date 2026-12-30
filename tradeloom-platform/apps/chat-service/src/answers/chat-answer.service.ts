import {
  Injectable,
  Logger,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import type { ChatKnowledgeSource } from '@prisma/client';
import {
  PrismaService,
  getErrorMessage,
  shopDate,
  apiError,
} from '@app/shared';
import { ChatSettingsService } from '../chat-settings.service';
import {
  CHAT_EFFORT,
  CHAT_MAX_TOKENS,
  CHAT_MODEL,
  MAX_TOOL_ROUNDS,
  chatTools,
  searchResultText,
  replyIn,
  systemPrompt,
  visitorLanguage,
} from './chat-prompt';
import type { PromptShop } from './chat-prompt';
import { ClaudeClient } from './claude-client';
import { KnowledgeSearch } from './knowledge-search';
import { monthAllowance } from '../usage/chat-month';
import {
  TradeInEstimateDataSchema,
  tradeInEstimate,
} from './trade-in-estimate';
import { MAX_PRODUCT_SEARCHES, ProductSearch } from './product-search';
import type { ProductStore } from './product-search';

export type Usage = {
  inputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  outputTokens: number;
};

export type Answer = {
  text: string | null;
  handOff: boolean;
  // The hand_off tool's reason, kept on the conversation for the lead
  handOffReason: string | null;
  notAnswered: boolean;
  model: string;
  usage: Usage;
};

const HAND_OFF_REASONS = new Set<string>([
  'not_in_facts',
  'visitor_asked',
  'booking',
  'other',
]);
const KINDS = new Set<string>([
  'service',
  'location',
  'business',
  'trade_in',
  'faq',
  'web_page',
]);

/**
 * One answer from the Claude API with the shop's tools (docs/design/chatbot.md § 4),
 * nothing stored: ChatReplyService stores it with the conversation, the answer test
 * (eval/) runs it as it is. Every tool reads only the given shop; the model never sees
 * a tenant id.
 */
@Injectable()
export class ChatAnswerService {
  private readonly logger = new Logger(ChatAnswerService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: ChatSettingsService,
    private readonly search: KnowledgeSearch,
    private readonly claude: ClaudeClient,
    private readonly products: ProductSearch,
  ) {}

  /** The shop's plan (features, monthly allowance) and what its instructions need; 403 without `chat` */
  async shop(tenantId: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: {
        name: true,
        features: true,
        chatMessages: true,
        businessProfile: { select: { name: true, website: true } },
      },
    });
    if (!tenant) throw new NotFoundException('Shop not found');
    if (!tenant.features.includes('chat')) {
      throw new ForbiddenException(apiError('planLacksChat'));
    }
    const [settings, hasPages, basics] = await Promise.all([
      this.settings.get(tenantId),
      this.search.hasPages(tenantId),
      this.search.basics(tenantId),
    ]);
    const prompt: PromptShop = {
      shopName: tenant.businessProfile?.name ?? tenant.name,
      website: tenant.businessProfile?.website ?? null,
      botName: settings.botName,
      tone: settings.tone,
      hasTradeIn: tenant.features.includes('trade_in'),
      hasPages,
      products: productStore(settings),
      language: languageName(settings.language),
      basics,
    };
    // The allowance its plan gives and the extra messages bought this month (billing-service writes both, docs/design/billing.md § 4, § 6)
    return {
      features: tenant.features,
      allowance: await monthAllowance(
        this.prisma,
        tenantId,
        tenant.chatMessages,
      ),
      prompt,
    };
  }

  /**
   * The loop: the model with the shop's tools until it answers. `messages` is extended in
   * place with the rounds (the answer test reads them); `model` is CHAT_MODEL except in
   * the answer test, which compares models.
   */
  async answer(
    tenantId: string,
    shop: PromptShop,
    messages: Anthropic.MessageParam[],
    model: string = CHAT_MODEL,
  ): Promise<Answer> {
    const system = systemPrompt(shop, shopDate());
    const tools = chatTools(shop.hasTradeIn, shop.hasPages, !!shop.products);
    let productSearches = 0;
    const usage: Usage = {
      inputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      outputTokens: 0,
    };
    let handOff = false;
    let handOffReason: string | null = null;
    let notAnswered = false;
    let servedModel = model;
    for (let round = 0; ; round++) {
      const response = await this.callModel(tenantId, {
        model,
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
      servedModel = response.model;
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
          model: servedModel,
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
          model: servedModel,
          usage,
        };
      }
      // Sent back unmodified, thinking blocks included
      messages.push({ role: 'assistant', content: response.content });
      const results: Anthropic.ToolResultBlockParam[] = [];
      for (const call of calls) {
        if (call.name === 'hand_off') {
          handOff = true;
          const { reason, language } = readInput(call.input);
          handOffReason ??= HAND_OFF_REASONS.has(reason ?? '')
            ? reason!
            : 'other';
          notAnswered ||= reason === 'not_in_facts';
          results.push({
            type: 'tool_result',
            tool_use_id: call.id,
            content:
              // Worded as an instruction, not a notice: Haiku copied "the contact form is
              // shown below" into replies that then said nothing else (answer test v11)
              'Done: the form will appear under your reply. Now write the reply without repeating or describing this message. Start with what the facts you found say about the question (that the shop offers it, a price, that a price is set after a check, or that the facts do not say), then end with one short sentence that the visitor can ask the shop the rest with the form below. ' +
              replyIn(language),
          });
        } else if (call.name === 'trade_in_estimate' && shop.hasTradeIn) {
          results.push({
            type: 'tool_result',
            tool_use_id: call.id,
            content: await this.estimate(tenantId, call.input),
          });
        } else if (call.name === 'search_products' && shop.products) {
          const input = readInput(call.input);
          productSearches++;
          const found =
            productSearches > MAX_PRODUCT_SEARCHES
              ? "No more product searches for this message: answer with what the searches found, or give the store's address."
              : await this.products.search(
                  tenantId,
                  shop.products,
                  input.query ?? '',
                );
          results.push({
            type: 'tool_result',
            tool_use_id: call.id,
            content: `${found}\n\n${replyIn(input.language)}`,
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
            content: `${searchResultText(facts, shop.language)}\n\n${replyIn(input.language)}`,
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

  /** The trade_in_estimate tool: the device's fact by name, then the estimate on its data */
  private async estimate(tenantId: string, input: unknown): Promise<string> {
    const { device, language, storage, answers } = readEstimateInput(input);
    const fact = device ? await this.search.tradeIn(tenantId, device) : null;
    const data = TradeInEstimateDataSchema.safeParse(fact?.data);
    if (!fact || !data.success) {
      return `No trade-in prices for "${device}". Search kind trade_in for the device's exact name, then call trade_in_estimate again with it.`;
    }
    return tradeInEstimate(fact.title.replace(/^Trade-in: /, ''), data.data, {
      language,
      storage,
      answers,
    });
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
      throw new ServiceUnavailableException(apiError('assistantUnavailable'));
    }
  }
}

// A tool call's input, read defensively: the model's JSON is not trusted
function readInput(input: unknown): {
  query?: string;
  kind?: string;
  reason?: string;
  language: string | null;
} {
  if (!input || typeof input !== 'object') return { language: null };
  const record = input as Record<string, unknown>;
  const text = (value: unknown) =>
    typeof value === 'string' ? value : undefined;
  return {
    query: text(record.query),
    kind: text(record.kind),
    reason: text(record.reason),
    language: visitorLanguage(record.language),
  };
}

// The estimate tool's input, read defensively; at most 50 answers (a form never has more)
function readEstimateInput(input: unknown): {
  device: string;
  language: string | null;
  storage: string | null;
  answers: { question: string; answer: string }[];
} {
  const record =
    input && typeof input === 'object'
      ? (input as Record<string, unknown>)
      : {};
  const text = (value: unknown) =>
    typeof value === 'string' ? value.slice(0, 200) : '';
  const answers = Array.isArray(record.answers) ? record.answers : [];
  return {
    device: text(record.device),
    // A language name, never more: it goes back into the reply's instruction
    language: visitorLanguage(record.language),
    storage: text(record.storage) || null,
    answers: answers.slice(0, 50).flatMap((item: unknown) => {
      if (!item || typeof item !== 'object') return [];
      const pair = item as Record<string, unknown>;
      const question = text(pair.question);
      const answer = text(pair.answer);
      return question && answer ? [{ question, answer }] : [];
    }),
  };
}

// The API's HTTP status of a failed call (429, 529, …), for the log
function apiStatus(error: unknown): number | undefined {
  if (!(error instanceof Anthropic.APIError)) return undefined;
  const status: unknown = (error as { status?: unknown }).status;
  return typeof status === 'number' ? status : undefined;
}

/** The store the bot searches for product questions: set, and still one of the Allowed websites */
function productStore(settings: {
  productPlatform: ProductStore['platform'] | null;
  productStore: string | null;
  allowedOrigins: string[];
}): ProductStore | null {
  const { productPlatform, productStore: origin, allowedOrigins } = settings;
  return productPlatform && origin && allowedOrigins.includes(origin)
    ? { platform: productPlatform, origin }
    : null;
}

// The shop's language as the instructions name it ("sv" → "Swedish")
function languageName(code: string): string {
  return new Intl.DisplayNames(['en'], { type: 'language' }).of(code) ?? code;
}
