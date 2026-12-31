'use client';

import { BRAND_NAME } from '@tradeloom/brand';
import { useEffect, useState } from 'react';
import { TENANT_FEATURE_LABELS, TenantFeatureValues } from '@tradeloom/contracts';
import { useAuth } from '@/contexts/AuthContext';
import { ownerApi } from '@/lib/api';
import type { OwnerPlan, ShopDeal, ShopPlan } from '@/types';
import { Modal } from '@/components/legacy';
import { formatAmount } from '@/lib/plan-prices';
import { PRICE_SLOTS, dealFromForm, ownPricesFromInputs, priceInputs, slotKey } from './owner-labels';

/**
 * A shop's plan (Signups, Shops; docs/design/billing.md § 2): one of the owner's plans,
 * offered or not, given free by Tradeloom, and the shop's own deal (messages, features,
 * a note) over the plan's. Its features and chat allowance reach the shop on its next request.
 */
export function ShopPlanModal({
  shop,
  onClose,
  onSaved,
}: {
  shop: { id: string; name: string; plan: ShopPlan | null };
  onClose: () => void;
  onSaved: () => void;
}) {
  const { getToken } = useAuth();
  const [plans, setPlans] = useState<OwnerPlan[] | null>(null);
  const [chosen, setChosen] = useState<string | null>(shop.plan?.key ?? null);
  const deal = shop.plan?.deal ?? null;
  const [free, setFree] = useState(false);
  const [messages, setMessages] = useState(deal?.messages?.toString() ?? '');
  const [ownFeatures, setOwnFeatures] = useState((deal?.features.length ?? 0) > 0);
  const [features, setFeatures] = useState<ShopDeal['features']>(deal?.features ?? []);
  const [note, setNote] = useState(deal?.note ?? '');
  const [priceTexts, setPriceTexts] = useState<Record<string, string>>(priceInputs(deal?.prices ?? []));
  const [saving, setSaving] = useState(false);
  const ownPrices = ownPricesFromInputs(priceTexts);
  const formDeal = dealFromForm({ messages, ownFeatures, features, note, prices: ownPrices ?? [] });
  const chosenPlan = plans?.find((plan) => plan.key === chosen);
  const dealChanged = JSON.stringify(formDeal) !== JSON.stringify(deal);
  const messagesValid = messages.trim() === '' || /^\d{1,7}$/.test(messages.trim());
  // Free is a choice for a shop in a trial, ended, or paying; a pending shop is approved first
  const canGiveFree = shop.plan !== null && shop.plan.state !== 'pending' && shop.plan.state !== 'free';
  const toggleFeature = (feature: ShopDeal['features'][number]) =>
    setFeatures((current) =>
      current.includes(feature) ? current.filter((item) => item !== feature) : [...current, feature],
    );
  const [error, setError] = useState('');

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    ownerApi
      .getPlans(token)
      .then((all) => {
        if (!cancelled) setPlans(all);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'The plans could not be loaded');
      });
    return () => {
      cancelled = true;
    };
  }, [getToken]);

  const save = async () => {
    const token = getToken();
    if (!token || !chosen) return;
    setSaving(true);
    setError('');
    try {
      await ownerApi.setShopPlan(token, shop.id, {
        plan: chosen,
        ...(free && { free: true }),
        ...(dealChanged && { deal: formDeal }),
      });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The plan could not be saved');
      setSaving(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={`Plan of ${shop.name}`} size="md">
      <div className="space-y-5 text-sm">
        <fieldset className="space-y-2">
          <legend className="font-medium text-gray-900 mb-1">Plan</legend>
          {!plans && !error && <p className="text-gray-500">Loading plans…</p>}
          {plans?.map((plan) => (
            <label key={plan.key} className="flex items-start gap-2">
              <input
                type="radio"
                name="shop-plan"
                className="mt-1"
                checked={chosen === plan.key}
                onChange={() => setChosen(plan.key)}
              />
              <span>
                <span className="text-gray-900">{plan.name}</span>
                {!plan.offered && <span className="ml-2 text-xs text-gray-500">(not offered)</span>}
                <span className="block text-xs text-gray-500">
                  {plan.features.map((feature) => TENANT_FEATURE_LABELS[feature]).join(', ') || 'Settings only'}
                  {plan.features.includes('chat') &&
                    ` · ${plan.monthlyMessages.toLocaleString('en-GB')} chat messages a month`}
                </span>
              </span>
            </label>
          ))}
          <p className="text-gray-500">Settings, team and the dashboard are in every plan. Plans are edited under Plans.</p>
        </fieldset>

        {canGiveFree && (
          <label className="flex items-start gap-2">
            <input type="checkbox" className="mt-1" checked={free} onChange={(event) => setFree(event.target.checked)} />
            <span>
              <span className="text-gray-900">Free, given by {BRAND_NAME}</span>
              <span className="block text-xs text-gray-500">
                The shop keeps the plan without paying. Not for a shop paying through Stripe: it cancels in Settings → Billing first.
              </span>
            </span>
          </label>
        )}

        <fieldset className="space-y-3">
          <legend className="font-medium text-gray-900 mb-1">Own deal</legend>
          <label className="block">
            <span className="text-gray-700">Chat messages a month</span>
            <input
              type="text"
              inputMode="numeric"
              value={messages}
              onChange={(event) => setMessages(event.target.value)}
              placeholder="The plan's"
              aria-label="Own chat messages a month"
              className="mt-1 block w-40 rounded-lg border border-gray-300 px-2 py-1"
            />
            {!messagesValid && <span className="block text-xs text-red-700">A whole number, or blank for the plan&apos;s</span>}
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={ownFeatures} onChange={(event) => setOwnFeatures(event.target.checked)} />
            <span className="text-gray-700">Own features instead of the plan&apos;s</span>
          </label>
          {ownFeatures && (
            <div className="ml-6 flex flex-wrap gap-x-4 gap-y-1">
              {TenantFeatureValues.map((feature) => (
                <label key={feature} className="flex items-center gap-1.5">
                  <input type="checkbox" checked={features.includes(feature)} onChange={() => toggleFeature(feature)} />
                  <span>{TENANT_FEATURE_LABELS[feature]}</span>
                </label>
              ))}
            </div>
          )}
          <div>
            <span className="text-gray-700">Own price on this plan (excl. VAT)</span>
            <div className="mt-1 grid grid-cols-2 gap-2">
              {PRICE_SLOTS.map((slot) => {
                const planPrice = chosenPlan?.prices.find(
                  (price) => price.currency === slot.currency && price.interval === slot.interval,
                );
                return (
                  <label key={slotKey(slot)} className="block text-xs text-gray-500">
                    {slot.currency === 'SEK' ? 'kr' : '€'} a {slot.interval}
                    <input
                      type="text"
                      inputMode="decimal"
                      value={priceTexts[slotKey(slot)] ?? ''}
                      onChange={(event) =>
                        setPriceTexts((current) => ({ ...current, [slotKey(slot)]: event.target.value }))
                      }
                      placeholder={planPrice ? formatAmount(planPrice.amount, planPrice.currency) : 'None'}
                      aria-label={`Own price, ${slot.currency} a ${slot.interval}`}
                      className="mt-0.5 block w-full rounded-lg border border-gray-300 px-2 py-1 text-sm text-gray-900"
                    />
                  </label>
                );
              })}
            </div>
            {ownPrices === null && <span className="block text-xs text-red-700">An amount above 0, or blank for the plan&apos;s</span>}
            <span className="block text-xs text-gray-500">
              Used when the shop next pays or changes plan; a shop already paying keeps its price.
            </span>
          </div>
          <label className="block">
            <span className="text-gray-700">Note</span>
            <input
              type="text"
              value={note}
              maxLength={500}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Why the shop has this deal"
              className="mt-1 block w-full rounded-lg border border-gray-300 px-2 py-1"
            />
          </label>
          <p className="text-gray-500">Blank fields are the plan&apos;s. Messages, features and the note stay when the plan changes; own prices belong to this plan.</p>
        </fieldset>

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
            disabled={
              saving ||
              !chosen ||
              !messagesValid ||
              ownPrices === null ||
              (ownFeatures && features.length === 0) ||
              (chosen === shop.plan?.key && !free && !dealChanged)
            }
            className="px-3 py-1.5 rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
          >
            Save
          </button>
        </div>
      </div>
    </Modal>
  );
}
