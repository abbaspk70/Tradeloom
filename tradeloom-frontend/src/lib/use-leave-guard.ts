'use client';

import { useEffect } from 'react';

/**
 * A form with unsaved changes asks before the page is left (ui-rules.md → 5): closing the tab,
 * reloading or typing another address gets the browser's own question. Links inside the
 * dashboard are not asked about yet (Next.js has no event before a client navigation).
 */
export function useLeaveGuard(unsaved: boolean): void {
  useEffect(() => {
    if (!unsaved) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [unsaved]);
}
