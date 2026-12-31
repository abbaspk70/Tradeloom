'use client';

import { UI_LANGUAGES } from '@tradeloom/contracts';
import { Globe } from 'lucide-react';
import { useLocale, useTranslations } from 'use-intl';
import { Button } from '@/components/ui/button';
import { UI_LANGUAGE_NAMES } from '@/i18n/language';
import { switchUiLanguage } from '@/i18n/use-ui-language';

/** Svenska | English on the pages before sign-in (the cookie only); after it, the person's own choice decides */
export function LanguageSwitch() {
  const t = useTranslations('language');
  const current = useLocale();
  return (
    <div role="group" aria-label={t('switchTo')} className="flex items-center gap-1">
      <Globe className="mx-1 size-4 text-muted-foreground" aria-hidden="true" />
      {UI_LANGUAGES.map((language) => (
        <Button
          key={language}
          size="sm"
          variant={language === current ? 'secondary' : 'ghost'}
          aria-pressed={language === current}
          lang={language}
          onClick={() => language !== current && switchUiLanguage(language)}
        >
          {UI_LANGUAGE_NAMES[language]}
        </Button>
      ))}
    </div>
  );
}
