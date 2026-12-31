'use client';

import { BRAND_NAME } from '@tradeloom/brand';
import { useTranslations } from 'use-intl';
import { useAuth } from '@/contexts/AuthContext';
import { ErrorReporter } from './ErrorReporter';
import { FrameFoot } from './FrameFoot';
import { FrameMenu } from './FrameMenu';
import { FrameNotice } from './FrameNotice';
import { PhoneBar } from './PhoneBar';
import { useFrameCounts, useMenu, useOfferedPlans, useViewer } from './use-frame-data';

/**
 * The dashboard's frame (docs/design/dashboard-redesign.md → Order, step 3): the menu by use
 * in a sidebar on a computer, a bottom bar with Mer on a phone, the person and the shop in the
 * menu's foot, browser errors reported. Every screen sits in it at its old address.
 */
export function AppFrame({ banner, children }: { banner?: React.ReactNode; children: React.ReactNode }) {
  const t = useTranslations('frame');
  const { user } = useAuth();
  const viewer = useViewer();
  const groups = useMenu(viewer, useOfferedPlans(viewer));
  const counts = useFrameCounts(viewer);
  return (
    <div className="min-h-dvh bg-background font-sans text-foreground">
      <a href="#main" className="sr-only z-50 rounded-lg bg-card px-4 py-2 text-sm font-medium focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:ring-2 focus:ring-ring">
        {t('skipToContent')}
      </a>

      <aside aria-label={t('sidebar')} className="hidden border-r border-border bg-card lg:fixed lg:inset-y-0 lg:flex lg:w-64 lg:flex-col">
        <div className="flex h-14 shrink-0 items-center px-5">
          <span className="text-lg font-semibold">{BRAND_NAME}</span>
        </div>
        <div className="flex-1 overflow-y-auto px-3 py-2">
          <FrameMenu groups={groups} counts={counts} />
        </div>
        <div className="border-t border-border px-2 py-4">
          <FrameFoot />
        </div>
      </aside>

      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-border bg-card px-4 lg:hidden">
        <span className="text-lg font-semibold">{BRAND_NAME}</span>
        {user?.tenantName && <span className="truncate text-sm text-muted-foreground">{user.tenantName}</span>}
      </header>

      <div className="lg:pl-64">
        <main id="main" tabIndex={-1} className="px-4 pt-6 pb-24 outline-none sm:px-6 lg:px-8 lg:pb-8">
          <FrameNotice />
          {banner}
          {children}
        </main>
      </div>

      <PhoneBar groups={groups} counts={counts} />
      <ErrorReporter />
    </div>
  );
}
