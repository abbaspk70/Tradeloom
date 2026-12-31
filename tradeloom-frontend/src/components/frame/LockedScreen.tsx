'use client';

import type { TenantFeature } from '@tradeloom/contracts';
import { Lock } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'use-intl';
import { useCompany } from '@/components/company/use-company';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import type { LockOffer, NavLabel } from '@/lib/menu';

/** Each feature's name on the locked page, as its menu item calls it */
const PART_LABEL: Record<TenantFeature, NavLabel> = {
  chat: 'chatbot',
  catalog: 'lockedCatalog',
  trade_in: 'tradeIn',
  store_sync: 'integrations',
};

/**
 * A screen the shop's plan lacks (gap 6): for an admin, what the part does and how to get it
 * (Change plan, or Contact us for a part sold by talking to us); for Staff only that it is not
 * in the package.
 */
export function LockedScreen({ feature, offer, admin }: { feature: TenantFeature | null; offer: LockOffer | null; admin: boolean }) {
  const t = useTranslations('frame');
  const tn = useTranslations('nav');
  const company = useCompany();
  const part = feature ? tn(PART_LABEL[feature]) : null;
  return (
    <div className="mx-auto max-w-xl py-10 font-sans">
      <Card className="items-start gap-3">
        <span className="flex size-10 items-center justify-center rounded-full bg-accent text-accent-foreground" aria-hidden="true">
          <Lock className="size-5" />
        </span>
        <h1 className="text-2xl font-semibold">{part ? t('locked.title', { part }) : t('notInPlanTitle')}</h1>
        {admin && feature && offer ? (
          <>
            <p className="text-sm text-muted-foreground">{t(`locked.what.${feature}`)}</p>
            <p className="text-sm">{offer.kind === 'plan' ? t('locked.inPlan', { plan: offer.planName }) : t('locked.contact')}</p>
            {offer.kind === 'plan' ? (
              <Button asChild>
                <Link href="/settings?tab=billing">{t('locked.changePlan')}</Link>
              </Button>
            ) : (
              company?.supportEmail && (
                <Button asChild variant="outline">
                  <a href={`mailto:${company.supportEmail}`}>{t('locked.contactUs')}</a>
                </Button>
              )
            )}
          </>
        ) : (
          <p className="text-sm text-muted-foreground">{t('notInPlanText')}</p>
        )}
      </Card>
    </div>
  );
}
