import { z } from 'zod';
import { EmailSchema } from './auth.contracts';
import { CONTRACT_MESSAGES } from './contract-messages.contracts';
import {
  CHAT_MESSAGE_MAX_LENGTH,
  ChatLanguageSchema,
  MAX_CHAT_SUGGESTIONS,
} from './chat.contracts';
import { PlanKeySchema } from './plans.contracts';

// Demo shops (docs/design/go-to-market.md → M3): the operator enters a prospect's website,
// Tradeloom makes a shop marked as a demo (`Tenant.demoUntil`) with no people, reads the
// site's pages into its knowledge and opens its Try it chat from the owner area. Hand over
// invites the prospect as the shop's owner; the plan chosen starts when they accept.

/** The plan every demo is on: data on the Plans screen (made by a migration), never offered */
export const DEMO_PLAN_KEY = 'demo';
/** How long a demo lives unless handed over */
export const DEMO_DAYS = 30;
/** At most this many demos at once */
export const MAX_ACTIVE_DEMOS = 20;

/** A website's home page: https, no path needed (a path is kept, the origin is what counts) */
const WebsiteSchema = z
  .string()
  .trim()
  .regex(/^https:\/\/[^\s/]+\S*$/, CONTRACT_MESSAGES.httpsAddress)
  .max(500);

export const CreateDemoSchema = z.strictObject({
  website: WebsiteSchema,
  // Empty: the website's host name
  name: z.string().trim().max(200).nullish(),
});
export type CreateDemoDto = z.infer<typeof CreateDemoSchema>;

const NameSchema = z.string().trim().min(1).max(100);

export const HandOverDemoSchema = z.strictObject({
  email: EmailSchema,
  firstName: NameSchema,
  lastName: NameSchema,
  // An offered plan: it starts (trial included) when the owner accepts the invitation
  plan: PlanKeySchema,
});
export type HandOverDemoDto = z.infer<typeof HandOverDemoSchema>;

// The demo link (go-to-market.md → M3b): the prospect opens their bot from a link in an email.
// The secret is in the address's fragment (#…), so it never reaches a server's access log; the
// page sends it in each request's body. Only its hash is kept.

/** 32 random bytes, base64url */
export const DemoLinkSecretSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

export const DemoLinkOpenSchema = z.strictObject({
  secret: DemoLinkSecretSchema,
});
export type DemoLinkOpenDto = z.infer<typeof DemoLinkOpenSchema>;

export const DemoLinkAskSchema = z.strictObject({
  secret: DemoLinkSecretSchema,
  // Absent: a new conversation
  conversationId: z.uuid().nullish(),
  message: z.string().trim().min(1).max(CHAT_MESSAGE_MAX_LENGTH),
});
export type DemoLinkAskDto = z.infer<typeof DemoLinkAskSchema>;

/** I want this: the prospect asks to get the shop; the operator checks it is the owner */
export const DemoInterestSchema = z.strictObject({
  secret: DemoLinkSecretSchema,
  name: z.string().trim().min(1).max(100),
  email: EmailSchema,
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9 ()-]{5,30}$/, CONTRACT_MESSAGES.aPhoneNumber)
    .nullish(),
  message: z.string().trim().max(1000).nullish(),
});
export type DemoInterestDto = z.infer<typeof DemoInterestSchema>;
/** Requests kept per demo: a forwarded link cannot fill the table */
export const MAX_DEMO_INTERESTS = 20;

/** The questions offered under the greeting on the demo's page (the widget's suggestions) */
export const DemoSuggestionsSchema = z.strictObject({
  suggestions: z
    .array(z.string().trim().min(1).max(80))
    .max(MAX_CHAT_SUGGESTIONS)
    .refine((items) => new Set(items).size === items.length, {
      message: CONTRACT_MESSAGES.eachQuestionOnce,
    }),
});
export type DemoSuggestionsDto = z.infer<typeof DemoSuggestionsSchema>;

/** The shop's name for a demo: the one typed, else the website's host without www. */
export function demoName(website: string, name?: string | null): string {
  const typed = name?.trim();
  if (typed) return typed;
  return new URL(website.trim()).hostname.replace(/^www\./, '');
}

// Responses

export const DemoSchema = z.object({
  tenantId: z.string(),
  name: z.string(),
  website: z.string(),
  createdAt: z.iso.datetime(),
  // Deleted then, unless handed over
  demoUntil: z.iso.datetime(),
  // The open invitation of a hand-over: the plan starts when it is accepted
  handOver: z
    .object({ email: z.string(), expiresAt: z.iso.datetime() })
    .nullable(),
});
export type Demo = z.infer<typeof DemoSchema>;
export const DemoListSchema = z.array(DemoSchema);

/** What reading the site queued: pages from its sitemap (the shop's own, not products), or its home page alone */
export const DemoSiteReadSchema = z.object({
  added: z.number().int(),
  fromSitemap: z.boolean(),
  // The online store whose products the bot now searches live; null: none found
  store: z.enum(['shopify', 'woocommerce']).nullable(),
});
export type DemoSiteRead = z.infer<typeof DemoSiteReadSchema>;

export const CreatedDemoSchema = z.object({
  demo: DemoSchema,
  // Null when reading the site failed; Read the site again retries
  site: DemoSiteReadSchema.nullable(),
});
export type CreatedDemo = z.infer<typeof CreatedDemoSchema>;

/** Make link: the secret once; only its hash is kept */
export const DemoLinkMadeSchema = z.object({ secret: DemoLinkSecretSchema });
export type DemoLinkMade = z.infer<typeof DemoLinkMadeSchema>;

/** The demo's link as the operator sees it: its state, the requests and what was asked */
export const DemoLinkStateSchema = z.object({
  link: z
    .object({
      createdAt: z.iso.datetime(),
      firstOpenedAt: z.iso.datetime().nullable(),
      lastOpenedAt: z.iso.datetime().nullable(),
    })
    .nullable(),
  suggestions: z.array(z.string()),
  interests: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      email: z.string(),
      phone: z.string().nullable(),
      message: z.string().nullable(),
      createdAt: z.iso.datetime(),
    }),
  ),
  // The visitor's messages through the link, newest first (at most 50)
  asked: z.array(
    z.object({
      conversationId: z.uuid(),
      text: z.string(),
      createdAt: z.iso.datetime(),
    }),
  ),
});
export type DemoLinkState = z.infer<typeof DemoLinkStateSchema>;

/** The demo's page: the shop's bot in its own look and what it read */
export const DemoLinkPageSchema = z.object({
  shopName: z.string(),
  website: z.string(),
  language: ChatLanguageSchema,
  // Empty while the demo keeps the widget's English defaults: the page writes its own
  botName: z.string(),
  subtitle: z.string(),
  greeting: z.string(),
  color: z.string(),
  logoUrl: z.string().nullable(),
  suggestions: z.array(z.string()),
  // The pages the bot read (title, else the address)
  pages: z.array(z.object({ url: z.string(), title: z.string().nullable() })),
  // A request was already sent from this demo (the page then says so)
  interestSent: z.boolean(),
});
export type DemoLinkPage = z.infer<typeof DemoLinkPageSchema>;
