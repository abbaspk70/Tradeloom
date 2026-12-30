'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'use-intl';
import { UI_LANGUAGES, type UiLanguage } from '@tradeloom/contracts';
import { authApi, ApiError } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { UI_LANGUAGE_NAMES } from '@/i18n/language';
import { switchUiLanguage } from '@/i18n/use-ui-language';

/**
 * Svenska | English at the sidebar's foot (docs/design/languages.md): saved as the person's
 * own language, like Settings → Profile, so it holds on every device they sign in on
 */
export function SidebarLanguage() {
  const t = useTranslations('language');
  const tc = useTranslations('common');
  const current = useLocale();
  const { getToken } = useAuth();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const choose = (language: UiLanguage) => {
    const token = getToken();
    if (!token) return;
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
    <div className="mt-3 px-4">
      <nav aria-label={t('switchTo')} className="flex items-center gap-3 text-sm">
        <GlobeIcon />
        {UI_LANGUAGES.map((language) =>
          language === current ? (
            <span key={language} aria-current="true" className="font-medium text-white">
              {UI_LANGUAGE_NAMES[language]}
            </span>
          ) : (
            <button
              key={language}
              type="button"
              lang={language}
              disabled={saving}
              onClick={() => choose(language)}
              className="text-gray-400 underline-offset-2 hover:text-white hover:underline disabled:opacity-50"
            >
              {UI_LANGUAGE_NAMES[language]}
            </button>
          ),
        )}
      </nav>
      {error && (
        <p role="alert" className="mt-1 text-xs text-red-300">
          {error}
        </p>
      )}
    </div>
  );
}

const GlobeIcon = () => (
  <svg aria-hidden="true" className="w-4 h-4 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 21a9 9 0 100-18 9 9 0 000 18zm0 0c2.5-2.5 3.5-5.5 3.5-9S14.5 5.5 12 3m0 18c-2.5-2.5-3.5-5.5-3.5-9S9.5 5.5 12 3M3.5 9h17M3.5 15h17" />
  </svg>
);
