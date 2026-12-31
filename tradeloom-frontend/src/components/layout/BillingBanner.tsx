'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'use-intl';
import { billingApi } from '@/lib/api';
import { billingBanner, type BillingBanner as Banner } from '@/lib/billing-banner';

const TONES: Record<Banner['tone'], string> = {
  // Theme colours, so the banner follows dark mode on the moved screens
  info: 'border-border bg-accent text-accent-foreground',
  warning: 'border-transparent bg-attention text-attention-foreground',
  danger: 'border-transparent bg-destructive-soft text-destructive',
};

/**
 * A trial's days left, a failed payment or an ended plan, over every screen (admins only:
 * the billing route is theirs). Read once when the dashboard opens; a banner that cannot
 * be loaded is simply not shown, Settings → Billing says the rest.
 */
export function BillingBanner({ getToken }: { getToken: () => string | null }) {
  const t = useTranslations('billingBanner');
  const [banner, setBanner] = useState<Banner | null>(null);

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    billingApi
      .get(token)
      .then((billing) => {
        if (!cancelled) setBanner(billingBanner(billing));
      })
      .catch(() => {
        // Best effort: the banner is a reminder, the Billing tab shows any error
      });
    return () => {
      cancelled = true;
    };
  }, [getToken]);

  if (!banner) return null;
  return (
    <div className={`mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm ${TONES[banner.tone]}`}>
      <span>{t(banner.message, banner.values)}</span>
      <Link href="/settings?tab=billing" className="font-medium underline underline-offset-2 hover:no-underline">
        {t(banner.action)}
      </Link>
    </div>
  );
}
