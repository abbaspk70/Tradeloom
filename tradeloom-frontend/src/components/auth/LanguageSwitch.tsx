'use client';

import { useLocale, useTranslations } from 'use-intl';
import { UI_LANGUAGES } from '@tradeloom/contracts';
import { UI_LANGUAGE_NAMES } from '@/i18n/language';
import { switchUiLanguage } from '@/i18n/use-ui-language';

/** Svenska | English on the pages before sign-in; after it, Settings → Profile decides */
export function LanguageSwitch() {
  const t = useTranslations('language');
  const current = useLocale();
  return (
    <nav aria-label={t('switchTo')} className="absolute right-0 top-0 z-10 flex gap-3 px-4 pt-4 text-sm">
      {UI_LANGUAGES.map((language) =>
        language === current ? (
          <span key={language} aria-current="true" className="font-medium text-gray-900">
            {UI_LANGUAGE_NAMES[language]}
          </span>
        ) : (
          <button key={language} type="button" lang={language} onClick={() => switchUiLanguage(language)} className="text-blue-600 hover:text-blue-500">
            {UI_LANGUAGE_NAMES[language]}
          </button>
        ),
      )}
    </nav>
  );
}
