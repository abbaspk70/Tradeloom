'use client';

import { BRAND_NAME } from '@tradeloom/brand';
import { useCallback, useEffect, useState } from 'react';
import { TENANT_FEATURE_LABELS, TenantFeatureValues } from '@tradeloom/contracts';
import { useAuth } from '@/contexts/AuthContext';
import { ownerApi } from '@/lib/api';
import { amountInput, formatAmount, parseAmount, priceText } from '@/lib/plan-prices';
import type { BillingSettings, OwnerPlan, PaymentsMode, PriceMoves, TenantFeature } from '@/types';
import { Card, EmptyState, Modal, PageHeader } from '@/components/legacy';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  PRICE_SLOTS,
  changesShops,
  movedKeys,
  planFormFrom,
  planRequests,
  type PlanForm,
} from '@/components/owner/plan-form';
import { dateText } from '@/components/owner/billing-overview';
import { moveStateText, moveText, toStart } from '@/components/owner/price-moves';

/**
 * Plans and their prices (docs/design/billing.md § 2), Tradeloom's operator only. A plan's
 * features and chat messages reach every shop on it at once; a new price is a new row and
 * shops paying the old one keep it. The order is the signup page's.
 */
export default function PlansPage() {
  const { getToken, user } = useAuth();
  const [plans, setPlans] = useState<OwnerPlan[] | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState<OwnerPlan | 'new' | null>(null);
  const [moving, setMoving] = useState<OwnerPlan | null>(null);
  const [busy, setBusy] = useState(false);

  const fetchPlans = useCallback(
    (token: string) =>
      ownerApi
        .getPlans(token)
        .then((all) => {
          setPlans(all);
          setError('');
        })
        .catch((err: unknown) => setError(err instanceof Error ? err.message : 'The plans could not be loaded')),
    [],
  );

  useEffect(() => {
    const token = getToken();
    if (token) void fetchPlans(token);
  }, [getToken, fetchPlans]);

  if (user && user.role !== 'SUPER_ADMIN') {
    return <EmptyState title="Not available" description={`Plans are for ${BRAND_NAME}'s operator.`} />;
  }

  const run = async (action: (token: string) => Promise<unknown>, done: string) => {
    const token = getToken();
    if (!token) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action(token);
      setNotice(done);
      await fetchPlans(token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That did not work');
    } finally {
      setBusy(false);
    }
  };

  const move = (index: number, step: -1 | 1) => {
    if (!plans) return;
    const keys = movedKeys(
      plans.map((plan) => plan.key),
      index,
      step,
    );
    void run((token) => ownerApi.reorderPlans(token, keys), 'Order saved');
  };

  const remove = (plan: OwnerPlan) => {
    if (!window.confirm(`Delete the plan ${plan.name}? No shop has it.`)) return;
    void run((token) => ownerApi.deletePlan(token, plan.key), `${plan.name} deleted`);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Plans"
        description="What shops can choose at signup, in this order, and what each plan gives. Prices are excl. VAT."
        actions={
          <button
            type="button"
            onClick={() => setEditing('new')}
            className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-sm hover:bg-blue-700"
          >
            New plan
          </button>
        }
      />

      {error && <div className="px-4 py-3 rounded-lg text-sm bg-red-50 text-red-700 border border-red-200">{error}</div>}
      {notice && (
        <div className="px-4 py-3 rounded-lg text-sm bg-green-50 text-green-700 border border-green-200">{notice}</div>
      )}

      <Card>
        {!plans ? (
          <p className="text-sm text-gray-500">Loading…</p>
        ) : plans.length === 0 ? (
          <EmptyState title="No plans" description="Make the first one with New plan." />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="text-left text-gray-500 border-b border-gray-200">
                  <th className="py-2 pr-2 font-medium sr-only">Order</th>
                  <th className="py-2 pr-4 font-medium">Plan</th>
                  <th className="py-2 pr-4 font-medium">Gives</th>
                  <th className="py-2 pr-4 font-medium">Prices</th>
                  <th className="py-2 pr-4 font-medium text-right">Shops</th>
                  <th className="py-2 font-medium"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {plans.map((plan, index) => (
                  <tr key={plan.key} className="border-b border-gray-100 align-top">
                    <td className="py-2 pr-2 whitespace-nowrap">
                      <button
                        type="button"
                        aria-label={`Move ${plan.name} up`}
                        disabled={busy || index === 0}
                        onClick={() => move(index, -1)}
                        className="px-1 text-gray-500 hover:text-gray-900 disabled:opacity-30"
                      >
                        ▲
                      </button>
                      <button
                        type="button"
                        aria-label={`Move ${plan.name} down`}
                        disabled={busy || index === plans.length - 1}
                        onClick={() => move(index, 1)}
                        className="px-1 text-gray-500 hover:text-gray-900 disabled:opacity-30"
                      >
                        ▼
                      </button>
                    </td>
                    <td className="py-2 pr-4">
                      <p className="font-medium text-gray-900">{plan.name}</p>
                      <p className="text-xs text-gray-500">{plan.key}</p>
                      {!plan.offered && (
                        <span className="mt-1 inline-block rounded bg-gray-200 px-1.5 py-0.5 text-xs text-gray-700">
                          Not offered at signup
                        </span>
                      )}
                    </td>
                    <td className="py-2 pr-4 text-gray-700">
                      <p>{plan.features.map((feature) => TENANT_FEATURE_LABELS[feature]).join(', ') || 'Settings only'}</p>
                      {plan.features.includes('chat') && (
                        <p className="text-xs text-gray-500">
                          {plan.monthlyMessages.toLocaleString('en-GB')} chat messages a month,{' '}
                          {plan.chatServices.toLocaleString('en-GB')} chat services
                        </p>
                      )}
                    </td>
                    <td className="py-2 pr-4 text-gray-700 whitespace-nowrap">
                      {PRICE_SLOTS.map(({ slot, currency, interval }) => {
                        const text = priceText(plan.prices, currency, interval);
                        return text ? <p key={slot}>{text}</p> : null;
                      })}
                    </td>
                    <td className="py-2 pr-4 text-right text-gray-700">{plan.shops}</td>
                    <td className="py-2 text-right whitespace-nowrap space-x-2">
                      <button
                        type="button"
                        onClick={() => setEditing(plan)}
                        className="px-3 py-1.5 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50"
                      >
                        Edit
                      </button>
                      {plan.shops > 0 && (
                        <button
                          type="button"
                          onClick={() => setMoving(plan)}
                          className="px-3 py-1.5 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50"
                        >
                          Earlier prices
                        </button>
                      )}
                      {plan.shops === 0 && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => remove(plan)}
                          className="px-3 py-1.5 rounded-lg border border-red-300 text-red-700 hover:bg-red-50 disabled:opacity-50"
                        >
                          Delete
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-3 text-xs text-gray-500">
              A plan a shop has cannot be deleted; untick Offered at signup instead. A new price is for new
              shops; Earlier prices moves those paying an old one, with notice.
            </p>
          </div>
        )}
      </Card>

      <BillingSettingsCard />

      {moving && (
        <PriceMovesModal
          plan={moving}
          onClose={() => setMoving(null)}
          onStarted={(message) => {
            setMoving(null);
            setNotice(message);
          }}
        />
      )}

      {editing && (
        <PlanModal
          plan={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(message) => {
            setEditing(null);
            setNotice(message);
            const token = getToken();
            if (token) void fetchPlans(token);
          }}
        />
      )}
    </div>
  );
}

/**
 * The plan's paying shops on an earlier price (B6d): who pays what, who was told, and
 * the move. Starting emails each shop not told yet; Stripe moves it after the notice.
 */
function PriceMovesModal({
  plan,
  onClose,
  onStarted,
}: {
  plan: OwnerPlan;
  onClose: () => void;
  onStarted: (message: string) => void;
}) {
  const { getToken } = useAuth();
  const [moves, setMoves] = useState<PriceMoves | null>(null);
  const [error, setError] = useState('');
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    ownerApi
      .getPriceMoves(token, plan.key)
      .then((loaded) => {
        if (!cancelled) setMoves(loaded);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'The prices could not be loaded');
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, plan.key]);

  const startable = moves ? toStart(moves.shops) : [];

  const start = async () => {
    const token = getToken();
    if (!token || !moves) return;
    const count = startable.length;
    if (
      !window.confirm(
        `Email ${count === 1 ? 'one shop' : `${count} shops`} now that ${plan.name}'s price changes in ${moves.noticeDays} days? Each is then charged its new price from its first payment after that day.`,
      )
    ) {
      return;
    }
    setStarting(true);
    setError('');
    try {
      const result = await ownerApi.startPriceMoves(token, plan.key);
      onStarted(
        `${result.started === 1 ? 'One shop' : `${result.started} shops`} told; ${plan.name}'s new price from ${dateText(result.movesAt)}`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That did not work');
      setStarting(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={`${plan.name}: shops on an earlier price`} size="3xl">
      <div className="space-y-4">
        {error && <div className="px-4 py-3 rounded-lg text-sm bg-red-50 text-red-700 border border-red-200">{error}</div>}
        {!moves ? (
          !error && <p className="text-sm text-gray-500">Loading…</p>
        ) : moves.shops.length === 0 ? (
          <p className="text-sm text-gray-700">Every shop paying {plan.name} pays its current price.</p>
        ) : (
          <>
            <p className="text-sm text-gray-700">
              These shops pay through Stripe at a price that is no longer {plan.name}&apos;s current one. Moving them
              emails their admins now; {moves.noticeDays} days later (Billing settings) their subscription goes on the current price
              (their own, if they have one), charged from their next payment. Amounts are excl. VAT.
            </p>
            <table className="min-w-full text-sm">
              <thead>
                <tr className="text-left text-gray-500 border-b border-gray-200">
                  <th className="py-2 pr-4 font-medium">Shop</th>
                  <th className="py-2 pr-4 font-medium">Pays now → moves to</th>
                  <th className="py-2 font-medium">State</th>
                </tr>
              </thead>
              <tbody>
                {moves.shops.map((shop) => (
                  <tr key={shop.tenantId} className="border-b border-gray-100">
                    <td className="py-2 pr-4 text-gray-900">{shop.name}</td>
                    <td className="py-2 pr-4 text-gray-700 whitespace-nowrap">{moveText(shop)}</td>
                    <td className="py-2 text-gray-700">{moveStateText(shop)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg border border-gray-300 text-sm text-gray-700 hover:bg-gray-50"
          >
            Close
          </button>
          {startable.length > 0 && (
            <button
              type="button"
              disabled={starting}
              onClick={() => void start()}
              className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-sm hover:bg-blue-700 disabled:opacity-50"
            >
              {starting ? 'Telling shops…' : `Move ${startable.length === 1 ? 'one shop' : `${startable.length} shops`} to the current price`}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}

const inputClass = 'mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm';

/** A plan's fields and prices; a new plan also gets its key */
function PlanModal({
  plan,
  onClose,
  onSaved,
}: {
  plan: OwnerPlan | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const { getToken } = useAuth();
  const [form, setForm] = useState<PlanForm>(() => planFormFrom(plan));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const set = <K extends keyof PlanForm>(field: K, value: PlanForm[K]) =>
    setForm((current) => ({ ...current, [field]: value }));

  const toggle = (feature: TenantFeature) =>
    set(
      'features',
      form.features.includes(feature)
        ? form.features.filter((value) => value !== feature)
        : TenantFeatureValues.filter((value) => value === feature || form.features.includes(value)),
    );

  const save = async () => {
    const token = getToken();
    if (!token) return;
    const requests = planRequests(form, plan);
    if (!requests.ok) {
      setError(requests.error);
      return;
    }
    if (
      plan &&
      plan.shops > 0 &&
      changesShops(plan, requests.plan) &&
      !window.confirm(
        `${plan.shops} ${plan.shops === 1 ? 'shop has' : 'shops have'} ${plan.name}. They get the new features, chat messages and chat services at once. Save?`,
      )
    ) {
      return;
    }
    setSaving(true);
    setError('');
    try {
      if (plan) {
        await ownerApi.updatePlan(token, plan.key, requests.plan);
        await ownerApi.setPlanPrices(token, plan.key, requests.prices);
        onSaved(`${requests.plan.name} saved`);
      } else {
        await ownerApi.createPlan(token, { ...requests.plan, key: form.key.trim(), prices: requests.prices });
        onSaved(`${requests.plan.name} created`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The plan could not be saved');
      setSaving(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={plan ? `Edit ${plan.name}` : 'New plan'} size="lg">
      <div className="space-y-5 text-sm">
        <div className="grid grid-cols-2 gap-4">
          <label className="block">
            <span className="font-medium text-gray-700">Name</span>
            <input className={inputClass} value={form.name} maxLength={60} onChange={(e) => set('name', e.target.value)} />
          </label>
          <label className="block">
            <span className="font-medium text-gray-700">Key</span>
            <input
              className={`${inputClass} disabled:bg-gray-100`}
              value={form.key}
              disabled={plan !== null}
              maxLength={40}
              placeholder="e.g. chat_plus"
              onChange={(e) => set('key', e.target.value)}
            />
            <span className="text-xs text-gray-500">
              {plan ? 'Fixed: links use it (/signup?plan=…)' : 'Lowercase letters, digits and _; links use it'}
            </span>
          </label>
        </div>

        <fieldset className="space-y-2">
          <legend className="font-medium text-gray-700 mb-1">Gives</legend>
          {TenantFeatureValues.map((feature) => (
            <label key={feature} className="flex items-center gap-2">
              <input type="checkbox" checked={form.features.includes(feature)} onChange={() => toggle(feature)} />
              <span>{TENANT_FEATURE_LABELS[feature]}</span>
            </label>
          ))}
          <p className="text-xs text-gray-500">Settings, team and the dashboard are in every plan.</p>
        </fieldset>

        <label className="block w-60">
          <span className="font-medium text-gray-700">Chat messages a month</span>
          <input
            className={inputClass}
            inputMode="numeric"
            value={form.monthlyMessages}
            onChange={(e) => set('monthlyMessages', e.target.value)}
          />
        </label>

        <div className="flex w-60 flex-col gap-1">
          <Label htmlFor="plan-chat-services">Chat services</Label>
          <Input
            id="plan-chat-services"
            inputMode="numeric"
            value={form.chatServices}
            onChange={(e) => set('chatServices', e.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            The services with prices a shop without the catalog may add to its chat.
          </p>
        </div>

        <fieldset>
          <legend className="font-medium text-gray-700 mb-1">Prices (excl. VAT)</legend>
          <div className="grid grid-cols-2 gap-3">
            {PRICE_SLOTS.map(({ slot, currency, interval }) => (
              <label key={slot} className="block">
                <span className="text-gray-600">
                  {currency === 'SEK' ? 'kr' : '€'} a {interval}
                </span>
                <input
                  className={inputClass}
                  inputMode="decimal"
                  aria-label={`${currency} a ${interval}`}
                  value={form.prices[slot]}
                  onChange={(e) => set('prices', { ...form.prices, [slot]: e.target.value })}
                />
              </label>
            ))}
          </div>
          <p className="mt-1 text-xs text-gray-500">
            A changed price is for new subscriptions; shops paying the old one keep it.
          </p>
        </fieldset>

        <label className="flex items-center gap-2">
          <input type="checkbox" checked={form.offered} onChange={(e) => set('offered', e.target.checked)} />
          <span>Offered at signup</span>
        </label>

        {error && <p className="text-red-700">{error}</p>}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={save}
            disabled={saving}
            className="px-3 py-1.5 rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {plan ? 'Save plan' : 'Create plan'}
          </button>
        </div>
      </div>
    </Modal>
  );
}

const SETTINGS_NUMBERS: {
  field: 'trialDays' | 'trialMessages' | 'graceDays' | 'packMessages' | 'priceNoticeDays';
  label: string;
}[] = [
  { field: 'trialDays', label: 'Trial days' },
  { field: 'trialMessages', label: 'Chat messages in the trial' },
  { field: 'graceDays', label: 'Days after a failed payment' },
  { field: 'packMessages', label: 'Messages in an extra pack' },
  // The terms' notice period: Move shops to the new price (this screen) emails them now and
  // moves them this many days later; a move already started keeps its date
  { field: 'priceNoticeDays', label: 'Days of notice before a new price' },
];

/** The settings every plan shares: trial, grace period, the extra message pack, the price notice */
function BillingSettingsCard() {
  const { getToken } = useAuth();
  const [form, setForm] = useState<Record<string, string> | null>(null);
  const [payments, setPayments] = useState<PaymentsMode | null>(null);
  const [byHand, setByHand] = useState(true);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    ownerApi
      .getBillingSettings(token)
      .then((settings) => {
        if (cancelled) return;
        setForm(settingsForm(settings));
        setPayments(settings.payments);
        setByHand(settings.approveSignupsByHand);
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setMessage({ ok: false, text: err instanceof Error ? err.message : 'The settings could not be loaded' });
      });
    return () => {
      cancelled = true;
    };
  }, [getToken]);

  const save = async () => {
    const token = getToken();
    if (!token || !form) return;
    const numbers = SETTINGS_NUMBERS.map(({ field }) => [field, form[field].trim()] as const);
    const sek = parseAmount(form.packPriceSek);
    const eur = parseAmount(form.packPriceEur);
    if (numbers.some(([, value]) => !/^\d+$/.test(value)) || sek === null || eur === null) {
      setMessage({ ok: false, text: 'Every setting is a whole number; the pack prices are amounts' });
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      const saved = await ownerApi.saveBillingSettings(token, {
        ...(Object.fromEntries(numbers.map(([field, value]) => [field, Number(value)])) as Pick<
          BillingSettings,
          (typeof SETTINGS_NUMBERS)[number]['field']
        >),
        packPriceSek: sek,
        packPriceEur: eur,
        approveSignupsByHand: byHand,
      });
      setForm(settingsForm(saved));
      setByHand(saved.approveSignupsByHand);
      setMessage({ ok: true, text: 'Billing settings saved' });
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : 'The settings could not be saved' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <h2 className="text-base font-semibold text-gray-900">Billing settings</h2>
      <p className="mt-1 text-sm text-gray-500">
        For every plan. Trials, payments and extra packs use them once card payments are on.
      </p>
      {payments && <p className="mt-1 text-sm text-gray-700">Card payments: {PAYMENTS_LABELS[payments]}</p>}
      {!form ? (
        message ? (
          <p className="mt-3 text-sm text-red-700">{message.text}</p>
        ) : (
          <p className="mt-3 text-sm text-gray-500">Loading…</p>
        )
      ) : (
        <div className="mt-4 space-y-4 text-sm">
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
            {SETTINGS_NUMBERS.map(({ field, label }) => (
              <label key={field} className="block">
                <span className="text-gray-700">{label}</span>
                <input
                  className={inputClass}
                  inputMode="numeric"
                  value={form[field]}
                  onChange={(e) => setForm({ ...form, [field]: e.target.value })}
                />
              </label>
            ))}
            <label className="block">
              <span className="text-gray-700">Extra pack, kr</span>
              <input
                className={inputClass}
                inputMode="decimal"
                value={form.packPriceSek}
                onChange={(e) => setForm({ ...form, packPriceSek: e.target.value })}
              />
            </label>
            <label className="block">
              <span className="text-gray-700">Extra pack, €</span>
              <input
                className={inputClass}
                inputMode="decimal"
                value={form.packPriceEur}
                onChange={(e) => setForm({ ...form, packPriceEur: e.target.value })}
              />
            </label>
          </div>
          <p className="text-xs text-gray-500">
            Extra pack now: {formatAmount(parseAmount(form.packPriceSek) ?? 0, 'SEK')} /{' '}
            {formatAmount(parseAmount(form.packPriceEur) ?? 0, 'EUR')} excl. VAT
          </p>
          <div>
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4"
                checked={byHand}
                // Off only with card payments on: a trial must end with a way to pay
                disabled={payments === 'off' && byHand}
                onChange={(e) => setByHand(e.target.checked)}
                aria-describedby="signups-by-hand-help"
              />
              <span className="text-gray-700">Approve signups by hand</span>
            </label>
            <p id="signups-by-hand-help" className="mt-1 ml-6 text-xs text-gray-500">
              {byHand
                ? 'A new shop waits on the Signups screen until you approve it.'
                : 'A new shop opens, with its trial, once its owner confirms the email. You still get an email for each signup.'}
              {payments === 'off' && byHand && ' Can be switched off once card payments are on.'}
            </p>
          </div>
          {message && <p className={message.ok ? 'text-green-700' : 'text-red-700'}>{message.text}</p>}
          <button
            type="button"
            onClick={save}
            disabled={saving}
            className="px-3 py-1.5 rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
          >
            Save settings
          </button>
        </div>
      )}
    </Card>
  );
}

const PAYMENTS_LABELS: Record<PaymentsMode, string> = {
  off: 'off (no Stripe keys on this server)',
  test: 'Stripe test mode (no real money)',
  live: 'on (Stripe live)',
};

function settingsForm(settings: BillingSettings): Record<string, string> {
  return {
    trialDays: String(settings.trialDays),
    trialMessages: String(settings.trialMessages),
    graceDays: String(settings.graceDays),
    packMessages: String(settings.packMessages),
    priceNoticeDays: String(settings.priceNoticeDays),
    packPriceSek: amountInput(settings.packPriceSek),
    packPriceEur: amountInput(settings.packPriceEur),
  };
}
