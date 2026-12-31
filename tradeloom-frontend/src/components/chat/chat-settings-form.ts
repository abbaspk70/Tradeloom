import { CHAT_CONVERSATION_DAYS, CHAT_LANGUAGES, SaveChatSettingsSchema, type ChatSettingsResponse } from '@tradeloom/contracts';
import { z } from 'zod';
import { originsFromText } from '@/lib/chat-snippet';
import { withContract } from '@/lib/form-contract';

// Chat → Settings on the one form pattern (ui-rules.md → 5): what the fields hold, their first
// values from the saved settings, and the request, checked by SaveChatSettingsSchema itself.
// Pure, tested.

/** What Product questions can be: off ('') or the store's platform */
export const PRODUCT_PLATFORMS = ['', 'shopify', 'woocommerce'] as const;

const chatSettingsFields = z.object({
  enabled: z.boolean(),
  tone: z.string(),
  language: z.enum(CHAT_LANGUAGES),
  // One website per line
  origins: z.string(),
  handOffEmail: z.string(),
  visitorCopy: z.boolean(),
  weeklySummary: z.boolean(),
  privacyUrl: z.string(),
  serviceLink: z.string(),
  tradeInLink: z.string(),
  // The select's value: a number as text
  conversationDays: z.enum(CHAT_CONVERSATION_DAYS.map(String) as [string, ...string[]]),
  productPlatform: z.enum(PRODUCT_PLATFORMS),
  productStore: z.string(),
});
export type ChatSettingsForm = z.infer<typeof chatSettingsFields>;

export const chatSettingsForm = (settings: ChatSettingsResponse): ChatSettingsForm => ({
  enabled: settings.enabled,
  tone: settings.tone,
  language: settings.language,
  origins: settings.allowedOrigins.join('\n'),
  handOffEmail: settings.handOffEmail ?? '',
  visitorCopy: settings.visitorCopy,
  weeklySummary: settings.weeklySummary,
  privacyUrl: settings.privacyUrl ?? '',
  serviceLink: settings.serviceLink ?? '',
  tradeInLink: settings.tradeInLink ?? '',
  conversationDays: String(settings.conversationDays),
  productPlatform: settings.productPlatform ?? '',
  productStore: settings.productStore ?? '',
});

/** The form as the API takes it: an empty field clears its value; the store only with a platform */
export const toChatSettingsRequest = (form: ChatSettingsForm): z.input<typeof SaveChatSettingsSchema> => ({
  enabled: form.enabled,
  tone: form.tone.trim(),
  language: form.language,
  allowedOrigins: originsFromText(form.origins),
  handOffEmail: form.handOffEmail.trim() || null,
  visitorCopy: form.visitorCopy,
  weeklySummary: form.weeklySummary,
  privacyUrl: form.privacyUrl.trim() || null,
  serviceLink: form.serviceLink.trim() || null,
  tradeInLink: form.tradeInLink.trim() || null,
  conversationDays: Number(form.conversationDays) as (typeof CHAT_CONVERSATION_DAYS)[number],
  productPlatform: form.productPlatform || null,
  productStore: form.productPlatform ? form.productStore.trim() || null : null,
});

// The request's keys whose field has another name
const FIELD_OF: Record<string, keyof ChatSettingsForm> = { allowedOrigins: 'origins' };

export const chatSettingsSchema = withContract(chatSettingsFields, SaveChatSettingsSchema, toChatSettingsRequest, (key) => FIELD_OF[key] ?? key);

/** The first Allowed website is offered as the store when product questions are switched on */
export const storeFor = (form: Pick<ChatSettingsForm, 'origins' | 'productStore'>): string => form.productStore || (originsFromText(form.origins)[0] ?? '');
