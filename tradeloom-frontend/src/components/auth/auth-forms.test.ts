import { PASSWORD_MIN_LENGTH } from '@tradeloom/contracts';
import { describe, expect, it } from 'vitest';
import {
  EMPTY_SIGNUP_ACCOUNT,
  changePasswordFormSchema,
  loginFormSchema,
  newPasswordFormSchema,
  signupAccountFormSchema,
  signupCompanyFormSchema,
  signupErrorStep,
  toSignupRequest,
  type AuthFormMessages,
} from './auth-forms';

const M: AuthFormMessages = {
  emailInvalid: 'email',
  passwordMissing: 'password missing',
  passwordTooShort: 'too short',
  passwordsDiffer: 'differ',
  firstNameMissing: 'first name',
  lastNameMissing: 'last name',
  companyMissing: 'company',
};

const errors = (result: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }) =>
  Object.fromEntries((result.error?.issues ?? []).map((issue) => [issue.path.join('.'), issue.message]));

describe('the sign-in forms', () => {
  it('login asks for an address and any password, never the length rule', () => {
    expect(errors(loginFormSchema(M).safeParse({ email: 'nope', password: '' }))).toEqual({ email: 'email', password: 'password missing' });
    expect(loginFormSchema(M).safeParse({ email: ' anna@example.se ', password: '1' }).data).toEqual({ email: 'anna@example.se', password: '1' });
  });

  it('a new password has the contract’s length and is typed the same twice', () => {
    const short = 'x'.repeat(PASSWORD_MIN_LENGTH - 1);
    expect(errors(newPasswordFormSchema(M).safeParse({ password: short, confirmPassword: short }))).toEqual({ password: 'too short' });
    const long = 'x'.repeat(PASSWORD_MIN_LENGTH);
    expect(errors(newPasswordFormSchema(M).safeParse({ password: long, confirmPassword: `${long}y` }))).toEqual({ confirmPassword: 'differ' });
  });

  it('a change of password needs the current one and the new one twice', () => {
    const long = 'x'.repeat(PASSWORD_MIN_LENGTH);
    expect(errors(changePasswordFormSchema(M).safeParse({ currentPassword: '', password: long, confirmPassword: long }))).toEqual({ currentPassword: 'password missing' });
    expect(errors(changePasswordFormSchema(M).safeParse({ currentPassword: 'old', password: long, confirmPassword: 'y' }))).toEqual({ confirmPassword: 'differ' });
    expect(changePasswordFormSchema(M).safeParse({ currentPassword: 'old', password: long, confirmPassword: long }).success).toBe(true);
  });

  it('the account step names each missing field', () => {
    expect(errors(signupAccountFormSchema(M).safeParse(EMPTY_SIGNUP_ACCOUNT))).toEqual({
      firstName: 'first name',
      lastName: 'last name',
      email: 'email',
      password: 'too short',
    });
    expect(errors(signupCompanyFormSchema(M).safeParse({ companyName: '  ' }))).toEqual({ companyName: 'company' });
  });

  it('the request has no address of its own and the page’s language', () => {
    const account = { firstName: ' Anna ', lastName: 'Berg', email: ' anna@example.se', password: 'hemligt1', confirmPassword: 'hemligt1' };
    expect(toSignupRequest('chat', account, { companyName: ' Mobilfix ' }, 'sv')).toEqual({
      email: 'anna@example.se',
      password: 'hemligt1',
      firstName: 'Anna',
      lastName: 'Berg',
      companyName: 'Mobilfix',
      plan: 'chat',
      language: 'sv',
    });
  });

  it('an API error goes back to the step of its field', () => {
    expect(signupErrorStep('emailTaken')).toBe('account');
    expect(signupErrorStep('planNotOffered')).toBe('plan');
    expect(signupErrorStep(undefined)).toBe('company');
  });
});
