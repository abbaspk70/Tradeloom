import { PASSWORD_MIN_LENGTH, SignupSchema, type UiLanguage } from '@tradeloom/contracts';
import { z } from 'zod';
import type { SignupData } from '@/types';

// The forms of the pages before sign-in (docs/design/ui-rules.md → 5): what the fields hold,
// each check with its own message in the reader's language, and the request built from them.

/** The checks' messages, from the message files (`auth.form`, `common.passwordsDiffer`) */
export interface AuthFormMessages {
  emailInvalid: string;
  passwordMissing: string;
  passwordTooShort: string;
  passwordsDiffer: string;
  firstNameMissing: string;
  lastNameMissing: string;
  companyMissing: string;
}

const email = (m: AuthFormMessages) => z.string().trim().pipe(z.email(m.emailInvalid));
const newPassword = (m: AuthFormMessages) => z.string().min(PASSWORD_MIN_LENGTH, m.passwordTooShort);

/** A new password typed twice, the second one's error under it */
function withSamePassword<T extends z.ZodObject<{ password: z.ZodString; confirmPassword: z.ZodString }>>(schema: T, m: AuthFormMessages) {
  return schema.refine((form) => form.password === form.confirmPassword, { message: m.passwordsDiffer, path: ['confirmPassword'] });
}

export const loginFormSchema = (m: AuthFormMessages) =>
  z.object({
    email: email(m),
    // Never the length rule here: an older, shorter password must still sign in
    password: z.string().min(1, m.passwordMissing),
  });
export type LoginForm = z.infer<ReturnType<typeof loginFormSchema>>;

export const emailFormSchema = (m: AuthFormMessages) => z.object({ email: email(m) });
export type EmailForm = z.infer<ReturnType<typeof emailFormSchema>>;

export const newPasswordFormSchema = (m: AuthFormMessages) =>
  withSamePassword(z.object({ password: newPassword(m), confirmPassword: z.string() }), m);
export type NewPasswordForm = z.infer<ReturnType<typeof newPasswordFormSchema>>;

/** Settings → Security: the current password, then the new one twice */
export const changePasswordFormSchema = (m: AuthFormMessages) =>
  withSamePassword(z.object({ currentPassword: z.string().min(1, m.passwordMissing), password: newPassword(m), confirmPassword: z.string() }), m);
export type ChangePasswordForm = z.infer<ReturnType<typeof changePasswordFormSchema>>;

/** Signup in three steps (dashboard-redesign.md → Directions: B's signup in A's colours) */
export const SIGNUP_STEPS = ['plan', 'account', 'company'] as const;
export type SignupStep = (typeof SIGNUP_STEPS)[number];

export const signupAccountFormSchema = (m: AuthFormMessages) =>
  withSamePassword(
    z.object({
      firstName: z.string().trim().min(1, m.firstNameMissing),
      lastName: z.string().trim().min(1, m.lastNameMissing),
      email: email(m),
      password: newPassword(m),
      confirmPassword: z.string(),
    }),
    m,
  );
export type SignupAccountForm = z.input<ReturnType<typeof signupAccountFormSchema>>;

export const signupCompanyFormSchema = (m: AuthFormMessages) => z.object({ companyName: z.string().trim().min(1, m.companyMissing) });
export type SignupCompanyForm = z.input<ReturnType<typeof signupCompanyFormSchema>>;

export const EMPTY_SIGNUP_ACCOUNT: SignupAccountForm = { firstName: '', lastName: '', email: '', password: '', confirmPassword: '' };

/**
 * The signup request: no address of its own (the API makes it from the company's name), the
 * page's language as the owner's. Checked by the contract before it is sent.
 */
export function toSignupRequest(plan: string, account: SignupAccountForm, company: SignupCompanyForm, language: UiLanguage): SignupData {
  return SignupSchema.parse({
    email: account.email.trim(),
    password: account.password,
    firstName: account.firstName.trim(),
    lastName: account.lastName.trim(),
    companyName: company.companyName.trim(),
    plan,
    language,
  });
}

/** Which step an API error belongs to, so it shows under its field: a taken email on the account step */
export function signupErrorStep(code: string | undefined): SignupStep {
  if (code === 'emailTaken') return 'account';
  if (code === 'planNotOffered') return 'plan';
  return 'company';
}
