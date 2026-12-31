'use client';

import { useTranslations } from 'use-intl';
import { Button } from '@/components/ui/button';

/** A Chatbot tab's or card's read that failed: what is missing and Try again (ui-rules.md → 9) */
export function ChatLoadFailed({ message, onRetry }: { message: string; onRetry: () => void }) {
  const t = useTranslations('chat');
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg bg-destructive-soft px-4 py-3 text-sm text-destructive">
      {message}
      <Button size="sm" variant="outline" onClick={onRetry}>
        {t('tryAgain')}
      </Button>
    </div>
  );
}
