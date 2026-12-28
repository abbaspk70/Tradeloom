'use client';

import React, { useEffect, useState } from 'react';
import { TENANT_FEATURE_LABELS } from '@tradeloom/contracts';
import { billingApi } from '@/lib/api';
import { priceText } from '@/lib/plan-prices';
import type { BillingInterval, OfferedPlan, ShopBilling } from '@/types';
import { Button, Card, CardHeader, Modal } from '@/components/ui';
import {
  billingStatus,
  isCurrentChoice,
  packOffer,
  packsBought,
  yearlyLabel,
  yearlySavingText,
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
        if (!cancelled) setError(err instanceof Error ? err.message : 'Billing could not be loaded');
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, reload]);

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
      setError(err instanceof Error ? err.message : 'Stripe could not be opened');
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
      setError(err instanceof Error ? err.message : 'The plan could not be changed');
    } finally {
      setBusy('');
    }
  };

  if (!billing) {
    return (
      <Card>
        <CardHeader title="Billing" />
        <p className={`text-sm ${error ? 'text-red-700' : 'text-gray-500'}`}>{error || 'Loading…'}</p>
      </Card>
    );
  }

  const choosing = billing.canCheckout || billing.canChangePlan;
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader title="Your plan" description="What your shop has and pays. Prices are excl. VAT." />
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-lg font-semibold text-gray-900">{billing.plan.name}</p>
            <p className="text-sm text-gray-600">{billingStatus(billing)}</p>
            {billing.payments === 'test' && (
              <p className="mt-1 text-xs text-amber-700">Stripe test mode: no real money is charged.</p>
            )}
          </div>
          {billing.canManage && (
            <Button
              variant="secondary"
              isLoading={busy === 'portal'}
              onClick={() => goTo('portal', billingApi.openPortal)}
            >
              Manage billing
            </Button>
          )}
        </div>
        {billing.canManage && (
          <p className="mt-3 text-xs text-gray-500">Manage billing: your card, invoices and receipts, or cancel.</p>
        )}
        {billing.payments === 'off' && (
          <p className="mt-3 text-sm text-gray-500">Card payments are not open yet. Your plan stays as it is.</p>
        )}
        {confirming && (
          <p className="mt-3 rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-800">
            Thank you. Stripe is confirming your payment…
          </p>
        )}
        {afterCheckout && !afterPack && billing.canChangePlan && (
          <p className="mt-3 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">Your payment is confirmed.</p>
        )}
        {afterCheckout && !afterPack && polls === 0 && !billing.canChangePlan && (
          <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            Stripe has not confirmed the payment yet. Open this tab again in a minute.
          </p>
        )}
        {error && <p className="mt-3 text-sm text-red-700">{error}</p>}
      </Card>

      {choosing && (
        <Card>
          <CardHeader
            title={billing.canChangePlan ? 'Change plan' : 'Choose a plan'}
            description={
              billing.canChangePlan
                ? 'Stripe charges the difference at once with your card, or credits it to your next invoices.'
                : 'You pay by card through Stripe and can cancel at any time.'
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
                {option === 'month' ? 'Monthly' : yearlyLabel(billing.plans, billing.currency)}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {billing.plans.map((plan) => {
              const price = priceText(plan.prices, billing.currency, interval);
              const current = isCurrentChoice(billing, plan.key, interval);
              return (
                <div key={plan.key} className="flex flex-col rounded-lg border border-gray-200 p-4">
                  <p className="font-semibold text-gray-900">{plan.name}</p>
                  <p className="text-sm text-gray-700">{price ?? 'No price in your currency'}</p>
                  {interval === 'year' && yearlySavingText(plan.prices, billing.currency) && (
                    <p className="text-xs text-green-700">{yearlySavingText(plan.prices, billing.currency)}</p>
                  )}
                  <ul className="mt-2 flex-1 space-y-0.5 text-xs text-gray-600">
                    {plan.features.map((feature) => (
                      <li key={feature}>{TENANT_FEATURE_LABELS[feature]}</li>
                    ))}
                    <li>{plan.monthlyMessages.toLocaleString('en-GB')} chat messages a month</li>
                  </ul>
                  <div className="mt-3">
                    {current ? (
                      <span className="text-sm text-gray-500">Your plan</span>
                    ) : (
                      <Button
                        size="sm"
                        disabled={!price || busy !== ''}
                        isLoading={busy === plan.key}
                        onClick={() =>
                          billing.canChangePlan
                            ? setChangeTo(plan)
                            : goTo(plan.key, (token) =>
                                billingApi.startCheckout(token, { plan: plan.key, interval }),
                              )
                        }
                      >
                        {billing.canChangePlan ? 'Switch' : 'Choose'}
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
            title="Extra chat messages"
            description="When the chat has used this month's messages, a pack lets it answer again at once. It is for this month only."
          />
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="text-sm text-gray-700">
              <p>{packOffer(billing)}</p>
              {packsBought(billing) && <p className="mt-1 text-gray-500">{packsBought(billing)}</p>}
            </div>
            {billing.canBuyPack && (
              <Button
                variant="secondary"
                disabled={busy !== ''}
                isLoading={busy === 'pack'}
                onClick={() => goTo('pack', billingApi.buyPack)}
              >
                Buy {billing.pack.messages.toLocaleString('en-GB')} messages
              </Button>
            )}
          </div>
          {afterPack && billing.packMessagesThisMonth > 0 && (
            <p className="mt-3 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">
              Thank you. The extra messages are added: the chat answers again.
            </p>
          )}
          {afterPack && polls === 0 && billing.packMessagesThisMonth === 0 && (
            <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
              Stripe has not confirmed the payment yet. Open this tab again in a minute.
            </p>
          )}
        </Card>
      )}

      <Modal isOpen={changeTo !== null} onClose={() => setChangeTo(null)} title="Change plan" size="md">
        {changeTo && (
          <div className="space-y-4 text-sm text-gray-700">
            <p>
              Switch from <strong>{billing.plan.name}</strong> to <strong>{changeTo.name}</strong> (
              {priceText(changeTo.prices, billing.currency, interval)} excl. VAT)?
            </p>
            <p>
              It applies at once. Stripe charges the difference for the rest of this period now with your card, or credits
              it to your next invoices. Changing between monthly and yearly starts a new period today. If the card is
              declined, your plan stays as it is.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setChangeTo(null)}>
                Cancel
              </Button>
              <Button isLoading={busy === changeTo.key} onClick={() => changePlan(changeTo)}>
                Switch plan
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
