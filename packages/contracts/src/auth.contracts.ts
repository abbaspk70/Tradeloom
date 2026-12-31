import { z } from 'zod';
import type { TenantSettings } from './tenant.contracts';
import { jsonObject, optionalNotNull } from './common.contracts';
import type { TokenResponse } from './auth.responses';
import { PlanKeySchema } from './plans.contracts';

// Conversion conventions for every *.contracts.ts migrated from class-validator:
// - Bodies are z.strictObject (unknown keys → 400, like forbidNonWhitelisted).
// - @IsOptional() → .nullish(): class-validator skips validation for both
//   undefined and null, and the frontend relies on sending null.
// - @IsNotEmpty() on strings → .min(1). @IsUUID() → z.guid() (any version);
//   @IsUUID('4') → z.uuidv4().

const SLUG_MESSAGE =
  'Slug must contain only lowercase letters, numbers, and hyphens';
export const SlugSchema = z
  .string()
  .min(1)
  .regex(/^[a-z0-9-]+$/, SLUG_MESSAGE);

export const PASSWORD_MIN_LENGTH = 6;
const PasswordSchema = z.string().min(PASSWORD_MIN_LENGTH);

// Matches class-validator's isEmail() defaults (unicode allowed, TLD required,
// no leading/double dots, no IP literals) so existing accounts can still log in.
// Zod's default pattern rejects non-ASCII local parts.
const EMAIL_PATTERN =
  /^(?!\.)(?!.*\.\.)[^\s@"(),:;<>[\]\\]+@(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?\.)+[\p{L}]{2,}$/u;
export const EmailSchema = z.email({ pattern: EMAIL_PATTERN });

export const LoginSchema = z.strictObject({
  email: EmailSchema,
  password: PasswordSchema,
});
export type LoginDto = z.infer<typeof LoginSchema>;

// The dashboard's languages (docs/design/languages.md); the first is the default
export const UI_LANGUAGES = ['sv', 'en'] as const;
export const UiLanguageSchema = z.enum(UI_LANGUAGES);
export type UiLanguage = z.infer<typeof UiLanguageSchema>;
/** A stored language (User.language) as a UiLanguage; undefined when none or unknown */
export const uiLanguageOf = (
  value: string | null | undefined,
): UiLanguage | undefined =>
  UI_LANGUAGES.find((language) => language === value);

// Combined signup: creates tenant + owner user in one step
export const SignupSchema = z.strictObject({
  email: EmailSchema,
  password: PasswordSchema,
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  companyName: z.string().min(1),
  // The shop's address; left out by the signup page since 2026-12-31: made from companyName
  companySlug: SlugSchema.optional(),
  domain: z.string().nullish(),
  settings: jsonObject<TenantSettings>().nullish(),
  // The plan asked for (billing.md § 2): one the Plans screen offers; the shop starts with
  // its features and the operator can change it. Absent: DEFAULT_PLAN_KEY (Tradeloom)
  plan: PlanKeySchema.optional(),
  // The signup page's language: the owner's (User.language), so their emails and screens
  // follow it (docs/design/languages.md, step 3). Absent: the browser's, then Swedish
  language: UiLanguageSchema.optional(),
});
export type SignupDto = z.infer<typeof SignupSchema>;

// Kept for the auth-service signatures; the shape lives in auth.responses.ts
export type TokenResponseDto = TokenResponse;

export const RefreshTokenSchema = z.strictObject({
  refreshToken: z.string().min(1),
});
export type RefreshTokenDto = z.infer<typeof RefreshTokenSchema>;

export const ValidateTokenSchema = z.strictObject({
  token: z.string().min(1),
});
export type ValidateTokenDto = z.infer<typeof ValidateTokenSchema>;

export const ForgotPasswordSchema = z.strictObject({
  email: EmailSchema,
});
export type ForgotPasswordDto = z.infer<typeof ForgotPasswordSchema>;

export const ResetPasswordSchema = z.strictObject({
  token: z.string().min(1),
  newPassword: PasswordSchema,
});
export type ResetPasswordDto = z.infer<typeof ResetPasswordSchema>;

// The confirm link's token (docs/design/onboarding.md OB1)
export const VerifyEmailSchema = z.strictObject({
  token: z.string().min(1),
});
export type VerifyEmailDto = z.infer<typeof VerifyEmailSchema>;

// Send again: by address, as a waiting owner cannot sign in
export const ResendVerificationSchema = z.strictObject({
  email: EmailSchema,
});
export type ResendVerificationDto = z.infer<typeof ResendVerificationSchema>;

export const UpdateProfileSchema = z.strictObject({
  firstName: optionalNotNull(z.string()),
  lastName: optionalNotNull(z.string()),
  email: optionalNotNull(EmailSchema),
  // null: follow the browser
  language: UiLanguageSchema.nullish(),
});
export type UpdateProfileDto = z.infer<typeof UpdateProfileSchema>;

export const ChangePasswordSchema = z.strictObject({
  currentPassword: z.string().min(1),
  newPassword: PasswordSchema,
});
export type ChangePasswordDto = z.infer<typeof ChangePasswordSchema>;

// Settings → Profile → Delete my account: the person's own password again (docs/design/personal-data.md)
export const DeleteAccountSchema = z.strictObject({
  password: z.string().min(1).max(200),
});
export type DeleteAccountDto = z.infer<typeof DeleteAccountSchema>;
