'use client';

import { useEffect, useState } from 'react';
import { TENANT_FEATURE_LABELS } from '@tradeloom/contracts';
import { useAuth } from '@/contexts/AuthContext';
import { ownerApi } from '@/lib/api';
import type { OwnerPlan, ShopPlan } from '@/types';
import { Modal } from '@/components/ui';

/**
 * A shop's plan (Signups, Shops; docs/design/billing.md § 2): one of the owner's plans,
 * offered or not. Its features and chat allowance reach the shop on its next request.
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
  const [saving, setSaving] = useState(false);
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
      await ownerApi.setShopPlan(token, shop.id, chosen);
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
            disabled={saving || !chosen || chosen === shop.plan?.key}
            className="px-3 py-1.5 rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
          >
            Save plan
          </button>
        </div>
      </div>
    </Modal>
  );
}
