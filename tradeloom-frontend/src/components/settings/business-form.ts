import { DEFAULT_CURRENCY, LOCALES, SaveBusinessProfileSchema, type Locale } from '@tradeloom/contracts';
import { z } from 'zod';
import { withContract } from '@/lib/form-contract';
import type { BusinessProfile, SaveBusinessProfileData } from '@/types';

// Settings → Business on the form pattern (ui-rules.md → 5): the fields as text, the request
// built from them checked by the contract the gateway checks

const businessFields = z.object({
  name: z.string(),
  website: z.string(),
  email: z.string(),
  phone: z.string(),
  bookingUrl: z.string(),
  locale: z.enum(LOCALES),
  currency: z.string(),
});
export type BusinessForm = z.infer<typeof businessFields>;

/** The saved profile as the form shows it; a shop without one starts from the defaults */
export function toBusinessForm(profile: BusinessProfile | null): BusinessForm {
  return {
    name: profile?.name ?? '',
    website: profile?.website ?? '',
    email: profile?.email ?? '',
    phone: profile?.phone ?? '',
    bookingUrl: profile?.bookingUrl ?? '',
    locale: (profile?.locale as Locale | undefined) ?? LOCALES[0],
    currency: profile?.currency ?? DEFAULT_CURRENCY,
  };
}

// An emptied field clears it
const orNull = (value: string) => value.trim() || null;

/** The form as PUT /business-profile takes it */
export function toBusinessRequest(form: BusinessForm): SaveBusinessProfileData {
  return {
    name: form.name,
    website: orNull(form.website),
    email: orNull(form.email),
    phone: orNull(form.phone),
    bookingUrl: orNull(form.bookingUrl),
    locale: form.locale,
    currency: form.currency,
  };
}

export const businessFormSchema = withContract(businessFields, SaveBusinessProfileSchema, toBusinessRequest);
