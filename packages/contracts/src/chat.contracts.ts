import { z } from 'zod';
import {
  CONTRACT_MESSAGES,
  contractMessage,
} from './contract-messages.contracts';
import {
  PageQuerySchema,
  optionalNotNull,
  paginatedResponse,
} from './common.contracts';
import {
  ChatKeyRecordSchema,
  ChatKnowledgeSourceValues,
  ChatConversationRecordSchema,
  ChatLeadRecordSchema,
  ChatLeadStatusValues,
  ChatMessageRecordSchema,
  ChatQuestionRecordSchema,
  ChatSimpleServiceRecordSchema,
  ChatWebPageRecordSchema,
  ChatSettingsRecordSchema,
  ChatFeedbackValues,
  ChatProductPlatformValues,
} from './records.generated';

// The shop's chatbot on its own website (docs/design/chatbot.md). Settings and keys are
// the shop's (feature `chat`, admins); the widget's public routes come later.

/** A chat key's prefix: public, in the website snippet */
export const CHAT_KEY_PREFIX = 'tl_chat_';

/** At most this many keys that work at once (a new one while replacing the old) */
export const MAX_ACTIVE_CHAT_KEYS = 3;

/** Languages of the widget's own texts (greeting default, buttons); answers follow the visitor */
export const CHAT_LANGUAGES = ['en', 'sv'] as const;
export const ChatLanguageSchema = z.enum(CHAT_LANGUAGES);
export type ChatLanguage = z.infer<typeof ChatLanguageSchema>;

/**
 * A website allowed to use the shop's chat: an origin only (scheme, host, optional port),
 * written the way a browser sends it in the Origin header. https, or http on localhost.
 */
export const ChatOriginSchema = z
  .string()
  .trim()
  .transform((value) => value.replace(/\/+$/, '').toLowerCase())
  .refine(
    (value) =>
      /^https:\/\/[a-z0-9.-]+(:\d{1,5})?$/.test(value) ||
      /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(value),
    { message: CONTRACT_MESSAGES.websiteOrigin },
  );

/** Days a conversation is kept after its last message (docs/design/chatbot.md § 7) */
export const CHAT_CONVERSATION_DAYS = [30, 90, 180] as const;
export const ChatConversationDaysSchema = z.union(
  CHAT_CONVERSATION_DAYS.map((days) => z.literal(days)),
);
export type ChatConversationDays = (typeof CHAT_CONVERSATION_DAYS)[number];

/** A visitor's message, at most this long */
export const CHAT_MESSAGE_MAX_LENGTH = 1000;

/** A conversation ends (contact form) after this many visitor messages */
export const CHAT_CONVERSATION_MAX_MESSAGES = 30;

/** PUT /chat/settings: the whole settings */
/** The placeholders a service page link may use, filled per service (as the booking link's) */
export const CHAT_SERVICE_LINK_PLACEHOLDERS = [
  'entity_slug',
  'entity_name',
  'service_slug',
  'service_name',
] as const;

// A link on the shop's own website with placeholders filled per record; checked as
// text, since an unknown placeholder would reach visitors as is
const chatLinkSchema = (placeholders: readonly string[]) =>
  z
    .string()
    .trim()
    .max(500)
    .regex(/^https:\/\/[^\s/]+\S*$/, CONTRACT_MESSAGES.httpsAddress)
    .refine(
      (value) =>
        [...value.matchAll(/\{([^}]*)\}/g)].every((match) =>
          placeholders.includes(match[1]),
        ),
      {
        message: contractMessage('onlyPlaceholders', {
          names: placeholders.map((name) => `{${name}}`).join(', '),
        }),
      },
    );

/**
 * Where a visitor reads about a service on the shop's own website, on any platform:
 * https://phoneneed.se/pages/categories/laga-{entity_slug}.
 */
export const ChatServiceLinkSchema = chatLinkSchema(
  CHAT_SERVICE_LINK_PLACEHOLDERS,
);

/** The placeholders a trade-in page link may use, filled per device */
export const CHAT_TRADE_IN_LINK_PLACEHOLDERS = [
  'entity_slug',
  'entity_name',
] as const;

/**
 * Where a visitor sells a device to the shop (the trade-in request is made there, never
 * in the chat): https://phoneneed.se/pages/salj/{entity_slug}.
 */
export const ChatTradeInLinkSchema = chatLinkSchema(
  CHAT_TRADE_IN_LINK_PLACEHOLDERS,
);

/** The corners the widget can sit in */
export const CHAT_WIDGET_POSITIONS = ['right', 'left'] as const;
export const ChatWidgetPositionSchema = z.enum(CHAT_WIDGET_POSITIONS);
export type ChatWidgetPosition = z.infer<typeof ChatWidgetPositionSchema>;

/**
 * The chat button's icons (Chat → Look), drawn by the widget (public/chat-widget.js): a robot
 * with a visor (the default), the chat bubble with a robot's face, a robot's head, a bubble
 * with a sparkle, the plain chat bubble. Public: values are only ever added.
 */
export const CHAT_LAUNCHER_ICONS = [
  'robot',
  'bot_bubble',
  'robot_head',
  'sparkle',
  'bubble',
] as const;
export const ChatLauncherIconSchema = z.enum(CHAT_LAUNCHER_ICONS);
export type ChatLauncherIcon = z.infer<typeof ChatLauncherIconSchema>;

/** At most this many suggested questions under the greeting */
export const MAX_CHAT_SUGGESTIONS = 4;
/** At most this many paths where the widget is hidden */
export const MAX_CHAT_HIDDEN_PATHS = 20;

/** A path of the shop's site: "/checkout", or "/cart*" for everything starting so */
export const ChatPathSchema = z
  .string()
  .trim()
  .max(200)
  .regex(/^\/[^\s*?#]*\*?$/, CONTRACT_MESSAGES.pathPattern);

/** 0: no greeting bubble; else the seconds before it appears beside the button */
export const ChatTeaserDelaySchema = z
  .number()
  .int()
  .refine((seconds) => seconds === 0 || (seconds >= 3 && seconds <= 60), {
    message: CONTRACT_MESSAGES.teaserDelay,
  });

const ChatColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, CONTRACT_MESSAGES.colour);
const ChatMarginSchema = z.number().int().min(0).max(200);

/**
 * PUT /chat/settings/look: how the widget looks and greets (Chat → Look). Its own save,
 * so the Settings tab and the Look tab never overwrite each other's fields.
 */
export const ChatLookSchema = z.strictObject({
  botName: z.string().trim().min(1).max(40),
  // A line under the bot's name, e.g. "Answers at once, day and night"; empty: none
  subtitle: z.string().trim().max(60),
  logoUrl: z
    .url({ protocol: /^https$/ })
    .max(500)
    .nullish(),
  color: ChatColorSchema,
  position: ChatWidgetPositionSchema,
  sideMargin: ChatMarginSchema,
  bottomMargin: ChatMarginSchema,
  // The round button's text; empty: an icon only
  launcherLabel: z.string().trim().max(30),
  // Absent: the saved one is kept (a dashboard page loaded before the choice existed)
  launcherIcon: optionalNotNull(ChatLauncherIconSchema),
  greeting: z.string().trim().min(1).max(300),
  suggestions: z
    .array(z.string().trim().min(1).max(80))
    .max(MAX_CHAT_SUGGESTIONS)
    .refine((items) => new Set(items).size === items.length, {
      message: CONTRACT_MESSAGES.eachQuestionOnce,
    }),
  teaserDelay: ChatTeaserDelaySchema,
  hiddenPaths: z
    .array(ChatPathSchema)
    .max(MAX_CHAT_HIDDEN_PATHS)
    .refine((paths) => new Set(paths).size === paths.length, {
      message: CONTRACT_MESSAGES.eachPathOnce,
    }),
});
export type ChatLookDto = z.infer<typeof ChatLookSchema>;

/** PUT /chat/settings: everything but the look (ChatLookSchema) */
export const SaveChatSettingsSchema = z
  .strictObject({
    enabled: z.boolean(),
    tone: z.string().trim().max(300),
    language: ChatLanguageSchema,
    allowedOrigins: z
      .array(ChatOriginSchema)
      .max(10)
      .refine((origins) => new Set(origins).size === origins.length, {
        message: CONTRACT_MESSAGES.eachWebsiteOnce,
      }),
    handOffEmail: z.email().max(200).nullish(),
    // Email the visitor a confirmation when they send the contact form with an address; absent keeps it
    visitorCopy: z.boolean().optional(),
    // Email the shop's admins last week's summary every Monday; absent keeps it
    weeklySummary: z.boolean().optional(),
    privacyUrl: z
      .url({ protocol: /^https$/ })
      .max(500)
      .nullish(),
    conversationDays: ChatConversationDaysSchema,
    serviceLink: ChatServiceLinkSchema.nullish(),
    // Absent keeps it (older clients); null clears it
    tradeInLink: ChatTradeInLinkSchema.nullish(),
    // Product questions (chatbot.md § 11, S2): the store's platform and address, one of
    // allowedOrigins; null switches it off; absent keeps both (older clients)
    productPlatform: z.enum(ChatProductPlatformValues).nullish(),
    productStore: ChatOriginSchema.nullish(),
  })
  .refine(
    (settings) =>
      !settings.productPlatform ||
      (!!settings.productStore &&
        settings.allowedOrigins.includes(settings.productStore)),
    { message: CONTRACT_MESSAGES.productStoreAllowed, path: ['productStore'] },
  );
export type SaveChatSettingsDto = z.infer<typeof SaveChatSettingsSchema>;

/** GET /chat/settings: the saved settings, or the defaults before the first save */
export const ChatSettingsResponseSchema = ChatSettingsRecordSchema.omit({
  tenantId: true,
  createdAt: true,
  updatedAt: true,
}).extend({
  language: ChatLanguageSchema,
  conversationDays: ChatConversationDaysSchema,
  position: ChatWidgetPositionSchema,
  launcherIcon: ChatLauncherIconSchema,
});
export type ChatSettingsResponse = z.infer<typeof ChatSettingsResponseSchema>;

/** GET /chat/keys, POST /chat/keys: newest first, revoked ones kept for the record */
export const ChatKeyResponseSchema = ChatKeyRecordSchema.omit({
  tenantId: true,
});
export type ChatKeyResponse = z.infer<typeof ChatKeyResponseSchema>;
export const ChatKeyListResponseSchema = z.array(ChatKeyResponseSchema);

export const ChatKnowledgeSourceSchema = z.enum(ChatKnowledgeSourceValues);
export type ChatKnowledgeSource = z.infer<typeof ChatKnowledgeSourceSchema>;

/** GET /chat/knowledge: how much of the shop the bot knows, per kind of fact */
export const ChatKnowledgeSummaryResponseSchema = z.object({
  total: z.number().int(),
  bySource: z.record(ChatKnowledgeSourceSchema, z.number().int()),
  // The latest change to the copy; null while it is empty
  updatedAt: z.iso.datetime().nullable(),
});
export type ChatKnowledgeSummaryResponse = z.infer<
  typeof ChatKnowledgeSummaryResponseSchema
>;

/** POST /chat/knowledge/rebuild: the rebuild is queued and runs in a few seconds */
export const ChatKnowledgeRebuildResponseSchema = z.object({
  queued: z.literal(true),
});

/** The shop's own questions and answers for the bot (docs/design/chatbot.md, the shop's screens) */
export const MAX_CHAT_QUESTIONS = 100;
export const CHAT_QUESTION_MAX_LENGTH = 200;
export const CHAT_ANSWER_MAX_LENGTH = 1000;

/** POST /chat/questions, PUT /chat/questions/:id */
export const SaveChatQuestionSchema = z.strictObject({
  question: z.string().trim().min(1).max(CHAT_QUESTION_MAX_LENGTH),
  answer: z.string().trim().min(1).max(CHAT_ANSWER_MAX_LENGTH),
});
export type SaveChatQuestionDto = z.infer<typeof SaveChatQuestionSchema>;

/** GET /chat/questions: oldest first, as the shop wrote them */
export const ChatQuestionResponseSchema = ChatQuestionRecordSchema.omit({
  tenantId: true,
});
export type ChatQuestionResponse = z.infer<typeof ChatQuestionResponseSchema>;
export const ChatQuestionListResponseSchema = z.array(
  ChatQuestionResponseSchema,
);

/**
 * A chat-only shop's own services with prices (docs/design/chatbot.md § 2): the bot's services
 * when the shop's plan has no `catalog`. A shop may keep as many as its plan gives
 * (`Tenant.chatServices`, the Plans screen); no plan gives more than this.
 */
export const MAX_PLAN_CHAT_SERVICES = 5000;

const SimplePriceSchema = z.number().min(0).max(1_000_000).multipleOf(0.01);

/** POST /chat/services, PUT /chat/services/:id */
export const SaveChatSimpleServiceSchema = z
  .strictObject({
    name: z.string().trim().min(1).max(100),
    // The shop's own grouping ("Skärm", "Batteri")
    category: z.string().trim().max(60).nullish(),
    // Empty: the price is given after a look at the job
    price: SimplePriceSchema.nullish(),
    priceIsFrom: optionalNotNull(z.boolean()),
    // A range: price to priceTo ("500–900 kr")
    priceTo: SimplePriceSchema.nullish(),
    duration: z.string().trim().max(60).nullish(),
    description: z.string().trim().max(1000).nullish(),
    link: z
      .url({ protocol: /^https$/ })
      .max(500)
      .nullish(),
    // Where to book this service; else the shop's booking link (business profile)
    bookingLink: z
      .url({ protocol: /^https$/ })
      .max(500)
      .nullish(),
  })
  .superRefine((service, ctx) => {
    if (service.priceTo == null) return;
    if (service.price == null || service.priceTo <= service.price) {
      ctx.addIssue({
        code: 'custom',
        path: ['priceTo'],
        message: CONTRACT_MESSAGES.aboveThePrice,
      });
    } else if (service.priceIsFrom) {
      ctx.addIssue({
        code: 'custom',
        path: ['priceTo'],
        message: CONTRACT_MESSAGES.notWithFromPrice,
      });
    }
  });
export type SaveChatSimpleServiceDto = z.infer<
  typeof SaveChatSimpleServiceSchema
>;

/**
 * POST /chat/services/import (docs/design/onboarding.md OB3): a CSV file's rows, each the
 * whole service, matched to the list by name (case and spaces ignored): a match is updated,
 * the rest added. `removeMissing` also removes the services the file does not name (the file
 * becomes the list); without it nothing is removed. `dryRun` answers what would happen and
 * writes nothing.
 */
export const ImportChatSimpleServicesSchema = z.strictObject({
  rows: z.array(SaveChatSimpleServiceSchema).min(1).max(MAX_PLAN_CHAT_SERVICES),
  removeMissing: optionalNotNull(z.boolean()),
  dryRun: z.boolean(),
});
export type ImportChatSimpleServicesDto = z.infer<
  typeof ImportChatSimpleServicesSchema
>;

export const CHAT_SIMPLE_SERVICE_IMPORT_ACTIONS = [
  'create',
  'update',
  'unchanged',
  'remove',
] as const;
export const ChatSimpleServiceImportResultSchema = z.object({
  dryRun: z.boolean(),
  created: z.number().int(),
  updated: z.number().int(),
  unchanged: z.number().int(),
  removed: z.number().int(),
  // In the file's order, then the services removed
  rows: z.array(
    z.object({
      name: z.string(),
      action: z.enum(CHAT_SIMPLE_SERVICE_IMPORT_ACTIONS),
    }),
  ),
});
export type ChatSimpleServiceImportResult = z.infer<
  typeof ChatSimpleServiceImportResultSchema
>;

/** GET /chat/services: oldest first, as the shop wrote them */
export const ChatSimpleServiceResponseSchema =
  ChatSimpleServiceRecordSchema.omit({ tenantId: true }).extend({
    price: z.number().nullable(),
    priceTo: z.number().nullable(),
  });
export type ChatSimpleServiceResponse = z.infer<
  typeof ChatSimpleServiceResponseSchema
>;
export const ChatSimpleServiceListResponseSchema = z.array(
  ChatSimpleServiceResponseSchema,
);

/**
 * Pages of the shop's own website the bot reads (docs/design/chatbot.md § 2): each on one of
 * the shop's website addresses (Settings → allowedOrigins), read at once and again weekly
 */
export const MAX_CHAT_WEB_PAGES = 50;
export const WebPageUrlSchema = z.url({ protocol: /^https$/ }).max(500);

/** POST /chat/pages: addresses to add (one already in the list is skipped) */
export const AddChatWebPagesSchema = z.strictObject({
  urls: z.array(WebPageUrlSchema).min(1).max(MAX_CHAT_WEB_PAGES),
});
export type AddChatWebPagesDto = z.infer<typeof AddChatWebPagesSchema>;

/** POST /chat/pages/sitemap: the pages a sitemap lists, up to the limit */
export const AddChatSitemapSchema = z.strictObject({ url: WebPageUrlSchema });
export type AddChatSitemapDto = z.infer<typeof AddChatSitemapSchema>;

/** PUT /chat/pages/:id: tick or untick a page */
export const UpdateChatWebPageSchema = z.strictObject({
  included: z.boolean(),
});
export type UpdateChatWebPageDto = z.infer<typeof UpdateChatWebPageSchema>;

/** GET /chat/pages: oldest first; the page's text stays in chat-service */
export const ChatWebPageResponseSchema = ChatWebPageRecordSchema.omit({
  tenantId: true,
  text: true,
}).extend({
  // How many facts the page's text makes (0 until read)
  parts: z.number().int(),
});
export type ChatWebPageResponse = z.infer<typeof ChatWebPageResponseSchema>;
export const ChatWebPageListResponseSchema = z.array(ChatWebPageResponseSchema);

/** Why an address was not added: in the list already, not https, not on the Allowed websites, the limit */
export const CHAT_WEB_PAGE_SKIP_CODES = [
  'listed',
  'notHttps',
  'notAllowed',
  'limit',
] as const;
export type ChatWebPageSkipCode = (typeof CHAT_WEB_PAGE_SKIP_CODES)[number];

/** POST /chat/pages and /chat/pages/sitemap: what was added, and why the rest was not */
export const ChatWebPagesAddedResponseSchema = z.object({
  added: z.number().int(),
  // The first skipped addresses with the reason (English) and its code (the screen's text);
  // moreSkipped counts the rest
  skipped: z.array(
    z.object({
      url: z.string(),
      reason: z.string(),
      code: z.enum(CHAT_WEB_PAGE_SKIP_CODES).optional(),
    }),
  ),
  moreSkipped: z.number().int(),
});
export type ChatWebPagesAddedResponse = z.infer<
  typeof ChatWebPagesAddedResponseSchema
>;

/** POST /chat/try: a message in Try it (the shop's admins test the bot in Tradeloom) */
export const ChatTryMessageSchema = z.strictObject({
  // Absent: a new conversation
  conversationId: z.uuid().nullish(),
  message: z.string().trim().min(1).max(CHAT_MESSAGE_MAX_LENGTH),
});
export type ChatTryMessageDto = z.infer<typeof ChatTryMessageSchema>;

/** Why the bot did not answer: the conversation or the shop's month ran out */
export const ChatLimitSchema = z.enum(['conversation', 'allowance']);
export type ChatLimit = z.infer<typeof ChatLimitSchema>;

/**
 * The bot's reply; handOff: show the contact form (with or without a reply); booking: the
 * bot handed off for a booking, so the form also asks for a time that suits the visitor
 */
export const ChatReplyResponseSchema = z.object({
  conversationId: z.uuid(),
  reply: z.string().nullable(),
  // The answer's id, for the visitor's thumbs (POST /chat/widget/feedback); null without one
  messageId: z.uuid().nullable(),
  handOff: z.boolean(),
  booking: z.boolean(),
  limit: ChatLimitSchema.nullable(),
});
export type ChatReplyResponse = z.infer<typeof ChatReplyResponseSchema>;

/** GET /chat/usage: this month's answered messages against the allowance */
export const ChatUsageResponseSchema = z.object({
  month: z.string(),
  messages: z.number().int(),
  allowance: z.number().int(),
});
export type ChatUsageResponse = z.infer<typeof ChatUsageResponseSchema>;

/** The months the Usage tab shows, this one first */
export const CHAT_STATISTICS_MONTHS = 12;

/** One month of the chat: answered messages (Try it included, as in the allowance) and the website's numbers */
export const ChatMonthStatisticsSchema = z.object({
  month: z.string(),
  answered: z.number().int(),
  conversations: z.number().int(),
  notAnswered: z.number().int(),
  handedOff: z.number().int(),
  overAllowance: z.number().int(),
  leads: z.number().int(),
  leadsContacted: z.number().int(),
});
export type ChatMonthStatistics = z.infer<typeof ChatMonthStatisticsSchema>;

export const ChatStatisticsResponseSchema = z.object({
  allowance: z.number().int(),
  // CHAT_STATISTICS_MONTHS months, this one first; a month without use has zeros
  months: z.array(ChatMonthStatisticsSchema),
});
export type ChatStatisticsResponse = z.infer<
  typeof ChatStatisticsResponseSchema
>;

// The widget's public routes (docs/design/chatbot.md § 5): no login, the key names the
// shop and the request's Origin must be one of its allowed websites.

/** A chat key as the snippet carries it */
export const ChatKeySchema = z
  .string()
  .regex(/^tl_chat_[A-Za-z0-9_-]{20,40}$/, CONTRACT_MESSAGES.chatKey);

/** GET /chat/widget/config?key= */
export const ChatWidgetConfigQuerySchema = z.object({ key: ChatKeySchema });
export type ChatWidgetConfigQuery = z.infer<typeof ChatWidgetConfigQuerySchema>;

/**
 * A location the contact form offers (a shop with several; docs/design/chatbot.md step 5c):
 * its public name only
 */
export const ChatWidgetLocationSchema = z.object({
  id: z.string(),
  name: z.string(),
});
export type ChatWidgetLocation = z.infer<typeof ChatWidgetLocationSchema>;

/**
 * What the widget shows before the first message: the shop's look and words, and the names of
 * its active locations for the contact form, nothing else
 */
export const ChatWidgetConfigResponseSchema = z.object({
  botName: z.string(),
  subtitle: z.string(),
  logoUrl: z.string().nullable(),
  greeting: z.string(),
  color: z.string(),
  position: ChatWidgetPositionSchema,
  sideMargin: z.number().int(),
  bottomMargin: z.number().int(),
  launcherLabel: z.string(),
  launcherIcon: ChatLauncherIconSchema,
  suggestions: z.array(z.string()),
  teaserDelay: z.number().int(),
  hiddenPaths: z.array(z.string()),
  language: ChatLanguageSchema,
  privacyUrl: z.string().nullable(),
  // The form asks which one only when there are two or more
  locations: z.array(ChatWidgetLocationSchema),
});
export type ChatWidgetConfigResponse = z.infer<
  typeof ChatWidgetConfigResponseSchema
>;

/** POST /chat/widget/messages: a visitor's message; the reply is ChatReplyResponseSchema */
export const ChatWidgetMessageSchema = z.strictObject({
  key: ChatKeySchema,
  conversationId: z.uuid().nullish(),
  message: z.string().trim().min(1).max(CHAT_MESSAGE_MAX_LENGTH),
});
export type ChatWidgetMessageDto = z.infer<typeof ChatWidgetMessageSchema>;

export const ChatFeedbackSchema = z.enum(ChatFeedbackValues);
export type ChatFeedback = z.infer<typeof ChatFeedbackSchema>;

/** POST /chat/widget/feedback: the visitor's thumbs on an answer; null takes them back */
export const ChatWidgetFeedbackSchema = z.strictObject({
  key: ChatKeySchema,
  conversationId: z.uuid(),
  messageId: z.uuid(),
  feedback: ChatFeedbackSchema.nullable(),
});
export type ChatWidgetFeedbackDto = z.infer<typeof ChatWidgetFeedbackSchema>;

/** POST /chat/widget/leads: the contact form; an email or a phone number is required */
export const ChatWidgetLeadSchema = z
  .strictObject({
    key: ChatKeySchema,
    conversationId: z.uuid(),
    name: z.string().trim().min(1).max(100),
    email: z.email().max(200).nullish(),
    phone: z
      .string()
      .trim()
      .regex(/^\+?[0-9 ()-]{5,30}$/, CONTRACT_MESSAGES.aPhoneNumber)
      .nullish(),
    question: z.string().trim().min(1).max(CHAT_MESSAGE_MAX_LENGTH),
    // A booking request's time that suits the visitor, in their words ("tisdag em")
    preferredTime: z.string().trim().max(200).nullish(),
    // One of the shop's active locations (config.locations), when it has several
    locationId: z.uuid().nullish(),
  })
  .refine((lead) => !!lead.email || !!lead.phone, {
    message: CONTRACT_MESSAGES.emailOrPhone,
    path: ['email'],
  });
export type ChatWidgetLeadDto = z.infer<typeof ChatWidgetLeadSchema>;

export const ChatWidgetLeadResponseSchema = z.object({
  success: z.literal(true),
});

// ==================== Leads: the contact forms visitors sent (§ 9) ====================

export const ChatLeadStatusSchema = z.enum(ChatLeadStatusValues);
export type ChatLeadStatus = z.infer<typeof ChatLeadStatusSchema>;

/** GET /chat/leads: newest first, optionally one status and one location */
export const ChatLeadQuerySchema = PageQuerySchema.extend({
  status: ChatLeadStatusSchema.optional(),
  locationId: z.uuid().optional(),
});
export type ChatLeadQuery = z.infer<typeof ChatLeadQuerySchema>;

/**
 * PUT /chat/leads/:id: contacted, closed (also for spam) or back to new. Booked is set only
 * by Confirm booking, which needs the agreed time
 */
export const UpdateChatLeadSchema = z.strictObject({
  status: ChatLeadStatusSchema.exclude(['booked']),
});
export type UpdateChatLeadDto = z.infer<typeof UpdateChatLeadSchema>;

/**
 * POST /chat/leads/:id/booking (docs/design/chatbot.md step 5c): the time the shop agreed
 * with the visitor, in its own words; `emailVisitor` sends the visitor the confirmation
 * (only when the lead has an email address), with the shop's optional note. Again later: a
 * changed time
 */
export const ConfirmChatBookingSchema = z.strictObject({
  time: z.string().trim().min(1).max(200),
  note: z.string().trim().max(1000).nullish(),
  emailVisitor: z.boolean(),
  // Where the visitor comes (a location of the shop); kept on the lead, its address goes into
  // the email. Left out: the lead's own; null: none
  locationId: z.uuid().nullish(),
});
export type ConfirmChatBookingDto = z.infer<typeof ConfirmChatBookingSchema>;

export const ChatLeadListItemSchema = ChatLeadRecordSchema.omit({
  tenantId: true,
  conversationId: true,
  statusChangedBy: true,
  contactedAt: true,
});
export type ChatLeadListItem = z.infer<typeof ChatLeadListItemSchema>;
export const ChatLeadPageSchema = paginatedResponse(ChatLeadListItemSchema);

/** A message as the shop's screens show it */
export const ChatConversationMessageSchema = ChatMessageRecordSchema.pick({
  id: true,
  role: true,
  text: true,
  notAnswered: true,
  feedback: true,
  createdAt: true,
});
export type ChatConversationMessage = z.infer<
  typeof ChatConversationMessageSchema
>;

/** One lead with the conversation it came from, oldest message first */
export const ChatLeadResponseSchema = ChatLeadListItemSchema.extend({
  // The team member who last set the status; null before a change or once removed
  statusChangedByName: z.string().nullable(),
  messages: z.array(ChatConversationMessageSchema),
});
export type ChatLeadResponse = z.infer<typeof ChatLeadResponseSchema>;

// ==================== Conversations and unanswered questions (the shop's screens) ====================

/** "not_answered": the bot had no answer at least once; "handed_off": it showed the contact form */
export const CHAT_CONVERSATION_FILTERS = [
  'not_answered',
  'handed_off',
  // A visitor gave an answer a thumbs down
  'disliked',
] as const;
export const ChatConversationFilterSchema = z.enum(CHAT_CONVERSATION_FILTERS);
export type ChatConversationFilter = z.infer<
  typeof ChatConversationFilterSchema
>;

/**
 * The website's conversations, newest message first. `search` finds a visitor's conversations for a
 * privacy request: text in any message, or the name, email or phone of its contact form
 */
export const ChatConversationQuerySchema = PageQuerySchema.extend({
  filter: ChatConversationFilterSchema.optional(),
  search: z.string().trim().min(1).max(100).optional(),
});
export type ChatConversationQuery = z.infer<typeof ChatConversationQuerySchema>;

// The contact form sent from a conversation, to open it on the Leads screen
const ChatConversationLeadSchema = ChatLeadRecordSchema.pick({
  id: true,
  name: true,
  status: true,
});

export const ChatConversationListItemSchema = ChatConversationRecordSchema.pick(
  {
    id: true,
    messageCount: true,
    handedOff: true,
    handOffReason: true,
    createdAt: true,
    lastMessageAt: true,
  },
).extend({
  // The visitor's first message, to recognise the conversation
  firstMessage: z.string().nullable(),
  // Answers where the bot had nothing to answer with
  notAnsweredCount: z.number().int(),
  lead: ChatConversationLeadSchema.nullable(),
});
export type ChatConversationListItem = z.infer<
  typeof ChatConversationListItemSchema
>;
export const ChatConversationPageSchema = paginatedResponse(
  ChatConversationListItemSchema,
);

/** One conversation, oldest message first */
export const ChatConversationResponseSchema =
  ChatConversationListItemSchema.extend({
    messages: z.array(ChatConversationMessageSchema),
  });
export type ChatConversationResponse = z.infer<
  typeof ChatConversationResponseSchema
>;

/** A visitor's question the bot could not answer, and where it was asked */
export const ChatUnansweredQuestionSchema = z.object({
  text: z.string(),
  askedAt: z.string(),
  conversationId: z.string(),
});
export type ChatUnansweredQuestion = z.infer<
  typeof ChatUnansweredQuestionSchema
>;

/** Questions with mostly the same words, newest first; groups asked most often first */
export const ChatUnansweredGroupSchema = z.object({
  count: z.number().int(),
  lastAskedAt: z.string(),
  // At most UNANSWERED_GROUP_EXAMPLES, newest first
  questions: z.array(ChatUnansweredQuestionSchema),
});
export type ChatUnansweredGroup = z.infer<typeof ChatUnansweredGroupSchema>;
export const UNANSWERED_GROUP_EXAMPLES = 10;

export const ChatUnansweredResponseSchema = z.object({
  // Questions read: the website's not-answered ones still kept (newest 1,000 at most)
  questions: z.number().int(),
  groups: z.array(ChatUnansweredGroupSchema),
});
export type ChatUnansweredResponse = z.infer<
  typeof ChatUnansweredResponseSchema
>;
