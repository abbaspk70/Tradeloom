import { z } from 'zod';
import {
  ChatKeyRecordSchema,
  ChatKnowledgeSourceValues,
  ChatSettingsRecordSchema,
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
    { message: 'A website address like https://www.example.com (no path)' },
  );

/** PUT /chat/settings: the whole settings */
export const SaveChatSettingsSchema = z.strictObject({
  enabled: z.boolean(),
  botName: z.string().trim().min(1).max(40),
  greeting: z.string().trim().min(1).max(300),
  tone: z.string().trim().max(300),
  language: ChatLanguageSchema,
  allowedOrigins: z
    .array(ChatOriginSchema)
    .max(10)
    .refine((origins) => new Set(origins).size === origins.length, {
      message: 'Each website once',
    }),
  handOffEmail: z.email().max(200).nullish(),
  privacyUrl: z
    .url({ protocol: /^https$/ })
    .max(500)
    .nullish(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'A colour like #2563eb'),
});
export type SaveChatSettingsDto = z.infer<typeof SaveChatSettingsSchema>;

/** GET /chat/settings: the saved settings, or the defaults before the first save */
export const ChatSettingsResponseSchema = ChatSettingsRecordSchema.omit({
  tenantId: true,
  createdAt: true,
  updatedAt: true,
}).extend({ language: ChatLanguageSchema });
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
