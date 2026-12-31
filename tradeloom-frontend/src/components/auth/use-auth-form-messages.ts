'use client';

import { useMemo } from 'react';
import { useTranslations } from 'use-intl';
import type { AuthFormMessages } from './auth-forms';

/** The sign-in forms' check messages in the reader's language */
export function useAuthFormMessages(): AuthFormMessages {
  const t = useTranslations('auth.form');
  const tc = useTranslations('common');
  return useMemo(
    () => ({
      emailInvalid: t('emailInvalid'),
      passwordMissing: t('passwordMissing'),
      passwordTooShort: t('passwordTooShort'),
      passwordsDiffer: tc('passwordsDiffer'),
      firstNameMissing: t('firstNameMissing'),
      lastNameMissing: t('lastNameMissing'),
      companyMissing: t('companyMissing'),
    }),
    [t, tc],
  );
}

/** An API error as the form shows it: the code's text (already in the reader's language), else a general one */
export function apiErrorText(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}
