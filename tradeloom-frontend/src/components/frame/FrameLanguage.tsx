'use client';

import { UI_LANGUAGES, type UiLanguage } from '@tradeloom/contracts';
import { Globe } from 'lucide-react';
import { useState } from 'react';
import { useLocale, useTranslations } from 'use-intl';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { UI_LANGUAGE_NAMES } from '@/i18n/language';
import { switchUiLanguage } from '@/i18n/use-ui-language';
import { ApiError, authApi } from '@/lib/api';

/**
 * Svenska | English in the menu's foot (docs/design/languages.md): saved as the person's own
 * language, like Settings → Profile, so it holds on every device they sign in on
 */
export function FrameLanguage() {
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
    <div className="flex flex-col gap-1">
      <div role="group" aria-label={t('switchTo')} className="flex items-center gap-1">
        <Globe className="mx-1 size-4 text-muted-foreground" aria-hidden="true" />
        {UI_LANGUAGES.map((language) => (
          <Button
            key={language}
            size="sm"
            variant={language === current ? 'secondary' : 'ghost'}
            aria-pressed={language === current}
            lang={language}
            disabled={saving}
            onClick={() => language !== current && choose(language)}
          >
            {UI_LANGUAGE_NAMES[language]}
          </Button>
        ))}
      </div>
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
