'use client';

import { Info, X } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { useTranslations } from 'use-intl';
import { Button } from '@/components/ui/button';

// The one-line note when the new frame arrives (dashboard-redesign.md → Menu arrangement):
// shown until the person closes it, remembered in this browser
const DISMISSED_KEY = 'frame-notice:new-menu';
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const readDismissed = () => {
  try {
    return localStorage.getItem(DISMISSED_KEY) === '1';
  } catch {
    return true;
  }
};

export function FrameNotice() {
  const t = useTranslations('frame');
  const tc = useTranslations('common');
  // Hidden in the server's HTML: whether it was closed is known only in the browser
  const dismissed = useSyncExternalStore(subscribe, readDismissed, () => true);
  if (dismissed) return null;
  const dismiss = () => {
    try {
      localStorage.setItem(DISMISSED_KEY, '1');
    } catch {
      // Private mode: it shows again next time
    }
    listeners.forEach((listener) => listener());
  };
  return (
    <div role="status" className="mb-4 flex items-center gap-3 rounded-xl border border-border bg-accent px-4 py-2 font-sans text-sm text-accent-foreground">
      <Info className="size-4 shrink-0" aria-hidden="true" />
      <p className="flex-1">{t('newMenuNotice')}</p>
      <Button variant="ghost" size="icon" aria-label={tc('dismiss')} onClick={dismiss}>
        <X aria-hidden="true" />
      </Button>
    </div>
  );
}
