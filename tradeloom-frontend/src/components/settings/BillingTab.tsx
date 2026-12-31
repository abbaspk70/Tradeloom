'use client';

import React, { useEffect, useState } from 'react';
import { useTranslations } from 'use-intl';
import { useLocaleTag } from '@/i18n/use-locale-tag';
import { billingApi } from '@/lib/api';
import type { BillingInterval, OfferedPlan, ShopBilling } from '@/types';
import { Button, Card, CardHeader, Modal } from '@/components/legacy';
import {
  billingStatus,
  isCurrentChoice,
  packOffer,
  packsBought,
  planAmount,
  yearlyFreeMonths,
  yearlySavingAmount,
  type BillingPaying,
} from './billing-text';

/** After Checkout, Stripe's webhook confirms the payment a few seconds later */
const CONFIRM_POLL_MS = 2_000;
const CONFIRM_POLLS = 10;

/**
 * Settings → Billing (docs/design/billing.md § 7), admins: the shop's plan and what it
 * pays; Choose a plan (Stripe Checkout), Change plan (the difference invoiced at once) and Manage billing
 * (Stripe's portal: card, invoices, cancel). What was paid arrives from Stripe, so after
 * Checkout the tab checks again until the payment is confirmed.
 */
export function BillingTab({
  getToken,
  afterCheckout,
  afterPack,
}: {
  getToken: () => string | null;
  afterCheckout: boolean;
  afterPack: boolean;
}) {
  const t = useTranslations('settings.billing');
  const tc = useTranslations('common');
  const tf = useTranslations('features');
  const locale = useLocaleTag();
  const payingText = (paying: BillingPaying) =>
    paying ? t('perInterval', { amount: paying.amount, interval: paying.interval }) : t('paying');
  const [billing, setBilling] = useState<ShopBilling | null>(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [polls, setPolls] = useState(afterCheckout || afterPack ? CONFIRM_POLLS : 0);
  const [interval, setBillingInterval] = useState<BillingInterval>('month');
  const [busy, setBusy] = useState('');
  const [changeTo, setChangeTo] = useState<OfferedPlan | null>(null);

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    billingApi
      .get(token)
      .then((data) => {
        if (cancelled) return;
        setBilling(data);
        setError('');
        if (data.price) setBillingInterval(data.price.interval);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : t('loadFailed'));
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, reload, t]);

  // Waiting for Stripe's confirmation after Checkout: check again a few times
  // (a pack: until this month has extra messages)
  const confirming =
    polls > 0 && billing !== null && (afterPack ? billing.packMessagesThisMonth === 0 : !billing.canChangePlan);
  useEffect(() => {
    if (!confirming) return;
    const timer = setTimeout(() => {
      setPolls((left) => left - 1);
      setReload((n) => n + 1);
    }, CONFIRM_POLL_MS);
    return () => clearTimeout(timer);
  }, [confirming, reload]);

  /** Sends the admin to Stripe (Checkout or the portal) */
  const goTo = async (label: string, request: (token: string) => Promise<{ url: string }>) => {
    const token = getToken();
    if (!token) return;
    setBusy(label);
    setError('');
    try {
      const { url } = await request(token);
      window.location.assign(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('stripeFailed'));
      setBusy('');
    }
  };

  const changePlan = async (plan: OfferedPlan) => {
    const token = getToken();
    if (!token) return;
    setBusy(plan.key);
    setError('');
    try {
      setBilling(await billingApi.changePlan(token, { plan: plan.key, interval }));
      setChangeTo(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('changeFailed'));
    } finally {
      setBusy('');
    }
  };

  if (!billing) {
    return (
      <Card>
        <CardHeader title={t('title')} />
        <p className={`text-sm ${error ? 'text-red-700' : 'text-gray-500'}`}>{error || tc('loading')}</p>
      </Card>
    );
  }

  const choosing = billing.canCheckout || billing.canChangePlan;
  const status = billingStatus(billing, locale);
  const statusText =
    'paying' in status
      ? t(`status.${status.key}`, { date: 'date' in status ? status.date : '', paying: payingText(status.paying) })
      : t(`status.${status.key}`, { date: 'date' in status ? status.date : '' });
  const freeMonths = yearlyFreeMonths(billing.plans, billing.currency);
  const pack = packOffer(billing, locale);
  const bought = packsBought(billing, locale);
  const changeToAmount = changeTo ? planAmount(changeTo.prices, billing.currency, interval, locale) : null;
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader title={t('yourPlan')} description={t('yourPlanDescription')} />
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-lg font-semibold text-gray-900">{billing.plan.name}</p>
            <p className="text-sm text-gray-600">{statusText}</p>
            {billing.payments === 'test' && (
              <p className="mt-1 text-xs text-amber-700">{t('testMode')}</p>
            )}
          </div>
          {billing.canManage && (
            <Button
              variant="secondary"
              isLoading={busy === 'portal'}
              onClick={() => goTo('portal', billingApi.openPortal)}
            >
              {t('manage')}
            </Button>
          )}
        </div>
        {billing.canManage && (
          <p className="mt-3 text-xs text-gray-500">{t('manageHint')}</p>
        )}
        {billing.payments === 'off' && (
          <p className="mt-3 text-sm text-gray-500">{t('paymentsOff')}</p>
        )}
        {confirming && (
          <p className="mt-3 rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-800">
            {t('confirming')}
          </p>
        )}
        {afterCheckout && !afterPack && billing.canChangePlan && (
          <p className="mt-3 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">{t('confirmed')}</p>
        )}
        {afterCheckout && !afterPack && polls === 0 && !billing.canChangePlan && (
          <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            {t('notConfirmed')}
          </p>
        )}
        {error && <p className="mt-3 text-sm text-red-700">{error}</p>}
      </Card>

      {choosing && (
        <Card>
          <CardHeader
            title={billing.canChangePlan ? t('changeTitle') : t('chooseTitle')}
            description={
              billing.canChangePlan ? t('changeDescription') : t('chooseDescription')
            }
          />
          <div className="mb-4 inline-flex rounded-lg border border-gray-200 p-0.5 text-sm">
            {(['month', 'year'] as const).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setBillingInterval(option)}
                className={`rounded-md px-3 py-1 ${interval === option ? 'bg-blue-600 text-white' : 'text-gray-600 hover:bg-gray-50'}`}
              >
                {option === 'month' ? t('monthly') : freeMonths ? t('yearlyFree', { months: freeMonths }) : t('yearly')}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {billing.plans.map((plan) => {
              const amount = planAmount(plan.prices, billing.currency, interval, locale);
              const saving = interval === 'year' ? yearlySavingAmount(plan.prices, billing.currency, locale) : null;
              const current = isCurrentChoice(billing, plan.key, interval);
              return (
                <div key={plan.key} className="flex flex-col rounded-lg border border-gray-200 p-4">
                  <p className="font-semibold text-gray-900">{plan.name}</p>
                  <p className="text-sm text-gray-700">{amount ? t('perInterval', { amount, interval }) : t('noPrice')}</p>
                  {saving && <p className="text-xs text-green-700">{t('saveAYear', { amount: saving })}</p>}
                  <ul className="mt-2 flex-1 space-y-0.5 text-xs text-gray-600">
                    {plan.features.map((feature) => (
                      <li key={feature}>{tf(feature)}</li>
                    ))}
                    <li>{t('messagesAMonth', { count: plan.monthlyMessages, formatted: plan.monthlyMessages.toLocaleString(locale) })}</li>
                  </ul>
                  <div className="mt-3">
                    {current ? (
                      <span className="text-sm text-gray-500">{t('current')}</span>
                    ) : (
                      <Button
                        size="sm"
                        disabled={!amount || busy !== ''}
                        isLoading={busy === plan.key}
                        onClick={() =>
                          billing.canChangePlan
                            ? setChangeTo(plan)
                            : goTo(plan.key, (token) =>
                                billingApi.startCheckout(token, { plan: plan.key, interval }),
                              )
                        }
                      >
                        {billing.canChangePlan ? t('switch') : t('choose')}
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {(billing.canBuyPack || billing.packMessagesThisMonth > 0) && (
        <Card>
          <CardHeader
            title={t('packTitle')}
            description={t('packDescription')}
          />
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="text-sm text-gray-700">
              <p>{t('packOffer', pack)}</p>
              {bought && <p className="mt-1 text-gray-500">{t('packsBought', { count: bought })}</p>}
            </div>
            {billing.canBuyPack && (
              <Button
                variant="secondary"
                disabled={busy !== ''}
                isLoading={busy === 'pack'}
                onClick={() => goTo('pack', billingApi.buyPack)}
              >
                {t('buyPack', { messages: pack.messages })}
              </Button>
            )}
          </div>
          {afterPack && billing.packMessagesThisMonth > 0 && (
            <p className="mt-3 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">
              {t('packAdded')}
            </p>
          )}
          {afterPack && polls === 0 && billing.packMessagesThisMonth === 0 && (
            <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
              {t('notConfirmed')}
            </p>
          )}
        </Card>
      )}

      <Modal isOpen={changeTo !== null} onClose={() => setChangeTo(null)} title={t('changeTitle')} size="md">
        {changeTo && (
          <div className="space-y-4 text-sm text-gray-700">
            <p>
              {t.rich('changeConfirm', {
                from: billing.plan.name,
                to: changeTo.name,
                price: changeToAmount ? t('perInterval', { amount: changeToAmount, interval }) : t('noPrice'),
                strong: (chunks) => <strong>{chunks}</strong>,
              })}
            </p>
            <p>{t('changeExplained')}</p>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setChangeTo(null)}>
                {tc('cancel')}
              </Button>
              <Button isLoading={busy === changeTo.key} onClick={() => changePlan(changeTo)}>
                {t('switchPlan')}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
