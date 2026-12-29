'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'use-intl';
import { billingApi } from '@/lib/api';
import { billingBanner, type BillingBanner as Banner } from '@/lib/billing-banner';

const TONES: Record<Banner['tone'], string> = {
  info: 'bg-blue-50 border-blue-200 text-blue-900',
  warning: 'bg-amber-50 border-amber-200 text-amber-900',
  danger: 'bg-red-50 border-red-200 text-red-900',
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
