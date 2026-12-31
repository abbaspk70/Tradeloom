import { z } from 'zod';
import { CONTRACT_MESSAGES } from './contract-messages.contracts';
import { CurrencySchema } from './common.contracts';

// The languages the labels sent to a store come in (warranty, repair time,
// availability, "från"); the first is the default for a tenant without a profile
export const LOCALES = ['sv-SE', 'en-GB'] as const;
export const LocaleSchema = z.enum(LOCALES);
export type Locale = z.infer<typeof LocaleSchema>;
export const DEFAULT_LOCALE: Locale = 'sv-SE';

export const HttpUrlSchema = z.url({ protocol: /^https?$/ }).max(500);

// PUT /business-profile: the whole profile (created on the first save)
export const SaveBusinessProfileSchema = z.strictObject({
  name: z.string().trim().min(1).max(200),
  website: HttpUrlSchema.nullish(),
  email: z.email().max(200).nullish(),
  phone: z.string().trim().min(1).max(50).nullish(),
  // {service_slug} and {entity_slug} are filled per repair, so it is checked as text
  bookingUrl: z
    .string()
    .trim()
    .max(500)
    .regex(/^https?:\/\/\S+$/, CONTRACT_MESSAGES.httpAddress)
    .nullish(),
  locale: LocaleSchema,
  // Every price the shop sends to a store is in it
  currency: CurrencySchema,
});
export type SaveBusinessProfileDto = z.infer<typeof SaveBusinessProfileSchema>;
