import { z } from 'zod';
import { LocaleSchema } from './business-profile.contracts';
import { BusinessProfileRecordSchema } from './records.generated';

export const BusinessProfileSchema = BusinessProfileRecordSchema.extend({
  locale: LocaleSchema,
});
export type BusinessProfile = z.infer<typeof BusinessProfileSchema>;

// GET /business-profile: null until the shop saves one
export const BusinessProfileResponseSchema = BusinessProfileSchema.nullable();
export type BusinessProfileResponse = z.infer<
  typeof BusinessProfileResponseSchema
>;
