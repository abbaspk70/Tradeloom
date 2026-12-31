import { z } from 'zod';
import { EmailSchema } from './auth.contracts';
import { HttpUrlSchema } from './business-profile.contracts';
import { OperatorProfileRecordSchema } from './records.generated';

// Tradeloom's own company details (docs/design/dashboard-redesign.md → Product values):
// public, shown on the signup page, the website and in the footer of Tradeloom's own
// emails. Null: not known yet, and the line that shows it is left out.

const TextSchema = (max: number) => z.string().trim().min(1).max(max);

/** PUT /owner/company: every field, null clears one */
export const SaveOperatorProfileSchema = z.strictObject({
  legalName: TextSchema(200).nullish(),
  orgNumber: TextSchema(50).nullish(),
  vatNumber: TextSchema(50).nullish(),
  address: TextSchema(500).nullish(),
  supportEmail: EmailSchema.max(200).nullish(),
  websiteUrl: HttpUrlSchema.nullish(),
  termsUrl: HttpUrlSchema.nullish(),
  privacyUrl: HttpUrlSchema.nullish(),
  dpaUrl: HttpUrlSchema.nullish(),
});
export type SaveOperatorProfileDto = z.infer<typeof SaveOperatorProfileSchema>;

/** GET /company (public) and GET /owner/company */
export const OperatorProfileSchema = OperatorProfileRecordSchema.omit({
  id: true,
  updatedAt: true,
});
export type OperatorProfile = z.infer<typeof OperatorProfileSchema>;

/** Before the company exists: nothing to show */
export const EMPTY_OPERATOR_PROFILE: OperatorProfile = {
  legalName: null,
  orgNumber: null,
  vatNumber: null,
  address: null,
  supportEmail: null,
  websiteUrl: null,
  termsUrl: null,
  privacyUrl: null,
  dpaUrl: null,
};
