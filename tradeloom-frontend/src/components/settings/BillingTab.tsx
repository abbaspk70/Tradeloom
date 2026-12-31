'use client';

import { ExternalLink } from 'lucide-react';
import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { useLocaleTag } from '@/i18n/use-locale-tag';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { FilterGroup, FilterGroupItem } from '@/components/ui/filter-group';
import { LoadFailed } from '@/components/ui/load-failed';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/toast';
import { billingApi } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useTenantApi } from '@/lib/query/use-tenant-api';
import type { BillingInterval, OfferedPlan, ShopBilling } from '@/types';
import {
  afterStripe,
  billingStatus,
  isCurrentChoice,
  packOffer,
  packsBought,
  planAmount,
  yearlyFreeMonths,
  yearlySavingAmount,
  type BillingPaying,
  type StripeReturn,
  type StripeReturnState,
} from './billing-text';
import { useBilling, useChangePlan } from './use-billing';

/**
 * Settings → Billing (docs/design/billing.md § 7), admins: the shop's plan and what it pays;
 * Choose a plan (Stripe Checkout), Change plan (the difference invoiced at once) and Manage
 * billing (Stripe's portal: card, invoices, cancel). What was paid arrives from Stripe, so after
 * Checkout the tab reads again until the payment is confirmed.
 */
export function BillingTab({ afterCheckout, afterPack }: { afterCheckout: boolean; afterPack: boolean }) {
  const t = useTranslations('settings.billing');
  const from: StripeReturn | null = afterPack ? 'pack' : afterCheckout ? 'checkout' : null;
  const billing = useBilling(from);

  if (billing.isError && !billing.data) return <LoadFailed message={t('loadFailed')} onRetry={() => void billing.refetch()} />;
  if (!billing.data) {
    return (
      <div className="flex flex-col gap-6" aria-hidden="true">
        <Skeleton className="h-36" />
        <Skeleton className="h-72" />
      </div>
    );
  }
  return <BillingDetails billing={billing.data} from={from} returned={from ? afterStripe(billing.data, from, billing.reads) : null} />;
}

/** A note about the payment after Stripe's page: its words and tone, never colour alone */
function Note({ tone, children }: { tone: 'accent' | 'success' | 'attention'; children: React.ReactNode }) {
  return (
    <p
      role="status"
      className={cn(
        'rounded-lg px-3 py-2 text-sm',
        tone === 'accent' && 'bg-accent text-accent-foreground',
        tone === 'success' && 'bg-success-soft text-success',
        tone === 'attention' && 'bg-attention text-attention-foreground',
      )}
    >
      {children}
    </p>
  );
}

const RETURN_TONES = { confirming: 'accent', confirmed: 'success', notConfirmed: 'attention' } as const;

function BillingDetails({ billing, from, returned }: { billing: ShopBilling; from: StripeReturn | null; returned: StripeReturnState | null }) {
  const t = useTranslations('settings.billing');
  const locale = useLocaleTag();
  const { withToken } = useTenantApi();
  const [interval, setBillingInterval] = useState<BillingInterval>(billing.price?.interval ?? 'month');
  // Which button is sending the admin to Stripe (a plan's key, 'portal' or 'pack')
  const [leaving, setLeaving] = useState('');
  const [changeTo, setChangeTo] = useState<OfferedPlan | null>(null);

  const payingText = (paying: BillingPaying) => (paying ? t('perInterval', { amount: paying.amount, interval: paying.interval }) : t('paying'));
  const status = billingStatus(billing, locale);
  const statusText =
    'paying' in status
      ? t(`status.${status.key}`, { date: 'date' in status ? status.date : '', paying: payingText(status.paying) })
      : t(`status.${status.key}`, { date: 'date' in status ? status.date : '' });

  /** Sends the admin to Stripe (Checkout or the portal) */
  const goTo = (label: string, request: (token: string) => Promise<{ url: string }>) => {
    setLeaving(label);
    withToken(request)()
      .then(({ url }) => window.location.assign(url))
      .catch((err: unknown) => {
        toast.error(err instanceof Error ? err.message : t('stripeFailed'));
        setLeaving('');
      });
  };

  const choosing = billing.canCheckout || billing.canChangePlan;
  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle>{t('yourPlan')}</CardTitle>
          {billing.canManage && (
            <Button variant="outline" size="sm" loading={leaving === 'portal'} onClick={() => goTo('portal', billingApi.openPortal)}>
              {leaving !== 'portal' && <ExternalLink aria-hidden="true" />}
              {t('manage')}
            </Button>
          )}
          <CardDescription>{t('yourPlanDescription')}</CardDescription>
        </CardHeader>
        <div className="flex flex-col gap-1">
          <p className="flex flex-wrap items-center gap-2 text-xl font-semibold">
            {billing.plan.name}
            {billing.payments === 'test' && <Badge tone="attention">{t('testBadge')}</Badge>}
          </p>
          <p className="text-sm text-muted-foreground">{statusText}</p>
        </div>
        {billing.payments === 'test' && <p className="text-xs text-muted-foreground">{t('testMode')}</p>}
        {billing.canManage && <p className="text-xs text-muted-foreground">{t('manageHint')}</p>}
        {billing.payments === 'off' && <p className="text-sm text-muted-foreground">{t('paymentsOff')}</p>}
        {from === 'checkout' && returned && (
          <Note tone={RETURN_TONES[returned]}>{returned === 'confirming' ? t('confirming') : returned === 'confirmed' ? t('confirmed') : t('notConfirmed')}</Note>
        )}
      </Card>

      {choosing && (
        <PlanChoice
          billing={billing}
          interval={interval}
          onInterval={setBillingInterval}
          leaving={leaving}
          onChoose={(plan) =>
            billing.canChangePlan ? setChangeTo(plan) : goTo(plan.key, (token) => billingApi.startCheckout(token, { plan: plan.key, interval }))
          }
        />
      )}

      {(billing.canBuyPack || billing.packMessagesThisMonth > 0) && (
        <Card>
          <CardHeader>
            <CardTitle>{t('packTitle')}</CardTitle>
            {billing.canBuyPack && (
              <Button variant="outline" size="sm" disabled={leaving !== ''} loading={leaving === 'pack'} onClick={() => goTo('pack', billingApi.buyPack)}>
                {t('buyPack', { messages: packOffer(billing, locale).messages })}
              </Button>
            )}
            <CardDescription>{t('packDescription')}</CardDescription>
          </CardHeader>
          <div className="text-sm">
            <p>{t('packOffer', packOffer(billing, locale))}</p>
            {packsBought(billing, locale) && <p className="mt-1 text-muted-foreground">{t('packsBought', { count: packsBought(billing, locale) ?? '' })}</p>}
          </div>
          {from === 'pack' && returned && (
            <Note tone={RETURN_TONES[returned]}>{returned === 'confirming' ? t('confirming') : returned === 'confirmed' ? t('packAdded') : t('notConfirmed')}</Note>
          )}
        </Card>
      )}

      <ChangePlanQuestion billing={billing} plan={changeTo} interval={interval} onClose={() => setChangeTo(null)} />
    </div>
  );
}

function PlanChoice({
  billing,
  interval,
  onInterval,
  leaving,
  onChoose,
}: {
  billing: ShopBilling;
  interval: BillingInterval;
  onInterval: (interval: BillingInterval) => void;
  leaving: string;
  onChoose: (plan: OfferedPlan) => void;
}) {
  const t = useTranslations('settings.billing');
  const tf = useTranslations('features');
  const locale = useLocaleTag();
  const freeMonths = yearlyFreeMonths(billing.plans, billing.currency);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{billing.canChangePlan ? t('changeTitle') : t('chooseTitle')}</CardTitle>
        <CardDescription>{billing.canChangePlan ? t('changeDescription') : t('chooseDescription')}</CardDescription>
      </CardHeader>
      <FilterGroup label={t('payEvery')} value={interval} onValueChange={(value) => onInterval(value as BillingInterval)}>
        <FilterGroupItem value="month">{t('monthly')}</FilterGroupItem>
        <FilterGroupItem value="year">{freeMonths ? t('yearlyFree', { months: freeMonths }) : t('yearly')}</FilterGroupItem>
      </FilterGroup>
      <ul className="grid gap-4 md:grid-cols-3">
        {billing.plans.map((plan) => {
          const amount = planAmount(plan.prices, billing.currency, interval, locale);
          const saving = interval === 'year' ? yearlySavingAmount(plan.prices, billing.currency, locale) : null;
          const current = isCurrentChoice(billing, plan.key, interval);
          return (
            <li key={plan.key} className={cn('flex flex-col gap-3 rounded-xl border p-4', current ? 'border-primary bg-accent/40' : 'border-border')}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold">{plan.name}</h3>
                {current && <Badge tone="accent">{t('current')}</Badge>}
              </div>
              <div>
                <p className="text-sm font-medium">{amount ? t('perInterval', { amount, interval }) : t('noPrice')}</p>
                {saving && <p className="text-xs text-success">{t('saveAYear', { amount: saving })}</p>}
              </div>
              <ul className="flex-1 list-disc space-y-0.5 pl-4 text-xs text-muted-foreground">
                {plan.features.map((feature) => (
                  <li key={feature}>{tf(feature)}</li>
                ))}
                <li>{t('messagesAMonth', { count: plan.monthlyMessages, formatted: plan.monthlyMessages.toLocaleString(locale) })}</li>
              </ul>
              {!current && (
                <Button
                  size="sm"
                  variant={billing.canChangePlan ? 'outline' : 'default'}
                  className="w-full"
                  disabled={!amount || leaving !== ''}
                  loading={leaving === plan.key}
                  aria-label={`${billing.canChangePlan ? t('switch') : t('choose')} ${plan.name}`}
                  onClick={() => onChoose(plan)}
                >
                  {billing.canChangePlan ? t('switch') : t('choose')}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/** Change plan for a paying shop: the price and what Stripe charges, asked before it applies */
function ChangePlanQuestion({ billing, plan, interval, onClose }: { billing: ShopBilling; plan: OfferedPlan | null; interval: BillingInterval; onClose: () => void }) {
  const t = useTranslations('settings.billing');
  const tc = useTranslations('common');
  const locale = useLocaleTag();
  const change = useChangePlan();
  const amount = plan ? planAmount(plan.prices, billing.currency, interval, locale) : null;
  return (
    <AlertDialog open={plan !== null} onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        {plan && (
          <>
            <AlertDialogHeader>
              <AlertDialogTitle>{t('changeTitle')}</AlertDialogTitle>
              <AlertDialogDescription>
                {t.rich('changeConfirm', {
                  from: billing.plan.name,
                  to: plan.name,
                  price: amount ? t('perInterval', { amount, interval }) : t('noPrice'),
                  strong: (chunks) => <strong className="text-foreground">{chunks}</strong>,
                })}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <p className="text-sm text-muted-foreground">{t('changeExplained')}</p>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={change.isPending}>{tc('cancel')}</AlertDialogCancel>
              <Button
                loading={change.isPending}
                onClick={() =>
                  change.mutate(
                    { plan: plan.key, interval },
                    {
                      onSuccess: () => {
                        onClose();
                        toast.success(t('changed', { plan: plan.name }));
                      },
                      onError: (error) => toast.error(error instanceof Error ? error.message : t('changeFailed')),
                    },
                  )
                }
              >
                {t('switchPlan')}
              </Button>
            </AlertDialogFooter>
          </>
        )}
      </AlertDialogContent>
    </AlertDialog>
  );
}
