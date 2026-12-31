'use client';

import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { UI_LANGUAGES, type UiLanguage } from '@tradeloom/contracts';
import { authApi, ApiError } from '@/lib/api';
import { Card, CardHeader } from '@/components/legacy';
import { UI_LANGUAGE_NAMES, isUiLanguage } from '@/i18n/language';
import { switchUiLanguage } from '@/i18n/use-ui-language';

const BROWSER = 'browser';

/**
 * The dashboard's language for this person (docs/design/languages.md), on every device
 * they sign in on; "as my browser" follows the browser's language. Saved on change.
 */
export function LanguageCard({ current, getToken }: { current: UiLanguage | null; getToken: () => string | null }) {
  const t = useTranslations('profile');
  const tc = useTranslations('common');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const choose = (value: string) => {
    const token = getToken();
    if (!token) return;
    const language = isUiLanguage(value) ? value : null;
    setSaving(true);
    setError('');
    authApi
      .updateProfile(token, { language })
      .then(() => switchUiLanguage(language))
      .catch((err: unknown) => {
        setError(err instanceof ApiError ? err.message : tc('unexpectedError'));
        setSaving(false);
      });
  };

  return (
    <Card>
      <CardHeader title={t('languageTitle')} description={t('languageText')} />
      <label className="block max-w-xs">
        <span className="block text-sm font-medium text-gray-700 mb-1">{t('language')}</span>
        <select
          value={current ?? BROWSER}
          disabled={saving}
          onChange={(e) => choose(e.target.value)}
          className="block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value={BROWSER}>{t('asBrowser')}</option>
          {UI_LANGUAGES.map((language) => (
            <option key={language} value={language} lang={language}>
              {UI_LANGUAGE_NAMES[language]}
            </option>
          ))}
        </select>
      </label>
      {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
    </Card>
  );
}
