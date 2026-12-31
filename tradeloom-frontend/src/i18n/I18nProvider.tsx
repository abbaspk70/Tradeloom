'use client';

import { useMemo } from 'react';
import { IntlProvider, createTranslator } from 'use-intl';
import { z } from 'zod';
import zodEnglish from 'zod/v4/locales/en.js';
import zodSwedish from 'zod/v4/locales/sv.js';
import {
  setContractTranslator,
  setDraftTranslator,
  setErrorTranslator,
  setImportTranslator,
  type ContractTranslate,
  type ErrorTranslate,
  type ImportTranslate,
} from '@/lib/api/error-text';
import type { UiLanguage } from '@tradeloom/contracts';
import type { Messages } from './messages';

// Dates and times are shown on the shop's clock (root CLAUDE.md → Time)
const SHOP_TIME_ZONE = 'Europe/Stockholm';

/** The dashboard's texts in the chosen language, for every screen below it */
export function I18nProvider({ locale, messages, children }: { locale: UiLanguage; messages: Messages; children: React.ReactNode }) {
  // Outside React's tree, in the same language: the API's error texts (ApiError) and Zod's
  // checks of the forms (withContract). Set before the screens below render and fetch
  useMemo(() => {
    const translate = createTranslator({ locale, messages, namespace: 'apiErrors' });
    setErrorTranslator(translate as ErrorTranslate);
    setContractTranslator(createTranslator({ locale, messages, namespace: 'contractMessages' }) as ContractTranslate);
    setImportTranslator(createTranslator({ locale, messages, namespace: 'importMessages' }) as ImportTranslate);
    setDraftTranslator(createTranslator({ locale, messages, namespace: 'draftMessages' }) as ImportTranslate);
    z.config(locale === 'sv' ? zodSwedish() : zodEnglish());
  }, [locale, messages]);
  return (
    <IntlProvider locale={locale} messages={messages} timeZone={SHOP_TIME_ZONE}>
      {children}
    </IntlProvider>
  );
}
