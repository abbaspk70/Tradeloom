'use client';

import { useTranslations } from 'use-intl';
import { Button } from './button';

/** A read that failed (ui-rules.md → 9): what could not be loaded, and Try again */
export function LoadFailed({ message, onRetry }: { message: string; onRetry: () => void }) {
  const t = useTranslations('ui');
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg bg-destructive-soft px-4 py-3 font-sans text-sm text-destructive">
      {message}
      <Button size="sm" variant="outline" onClick={onRetry}>
        {t('tryAgain')}
      </Button>
    </div>
  );
}
