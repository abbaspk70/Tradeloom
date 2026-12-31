import { z } from 'zod';
import { EmailSchema } from './auth.contracts';
import { CONTRACT_MESSAGES } from './contract-messages.contracts';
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
