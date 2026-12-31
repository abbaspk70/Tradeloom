'use client';

import { BRAND_NAME } from '@tradeloom/brand';
import { useEffect, useState } from 'react';
import {
  SUBSCRIPTION_STATE_LABELS,
  SubscriptionStateValues,
  TENANT_APPROVAL_LABELS,
  TenantApprovalValues,
} from '@tradeloom/contracts';
import { useAuth } from '@/contexts/AuthContext';
import { ownerApi } from '@/lib/api';
import type { OwnerShop, PageMeta, SubscriptionState, TenantApproval } from '@/types';
import { Card, EmptyState, PageHeader, Pagination } from '@/components/legacy';
import { chatMessagesText, lastActiveText, shopPlanText } from '@/components/owner/owner-labels';
import { ShopPlanModal } from '@/components/owner/ShopPlanModal';
import { RetentionSettingsCard } from '@/components/owner/RetentionSettingsCard';
import { usageShare } from '@/components/chat/chat-usage';

/**
 * Every shop on Tradeloom (docs/design/billing.md § 1): plan, people, this month's chat
 * messages against the allowance, when it signed up and when someone last signed in
 * and Change plan (not of the operator's own shop); below, the data retention periods.
 * Tradeloom's operator (super admin) only.
 */
export default function ShopsPage() {
  const { getToken, user } = useAuth();
  const [approval, setApproval] = useState<TenantApproval | ''>('');
  const [state, setState] = useState<SubscriptionState | ''>('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<{ data: OwnerShop[]; meta: PageMeta } | null>(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [planFor, setPlanFor] = useState<OwnerShop | null>(null);
  const requestKey = `${approval}|${state}|${search}|${page}|${reload}`;
  const [loadedKey, setLoadedKey] = useState('');
  const isLoading = loadedKey !== requestKey;

  // The search runs a moment after typing stops
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    ownerApi
      .getShops(token, {
        approval: approval || undefined,
        state: state || undefined,
        search: search || undefined,
        page,
        limit: 50,
      })
      .then((data) => {
        if (cancelled) return;
        setResult(data);
        setError('');
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'The shops could not be loaded');
      })
      .finally(() => {
        if (!cancelled) setLoadedKey(requestKey);
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, approval, state, search, page, requestKey]);

  if (user && user.role !== 'SUPER_ADMIN') {
    return <EmptyState title="Not available" description={`Shops are for ${BRAND_NAME}'s operator.`} />;
  }

  const filters: { value: TenantApproval | ''; label: string }[] = [
    { value: '', label: 'All' },
    ...TenantApprovalValues.map((value) => ({ value, label: TENANT_APPROVAL_LABELS[value] })),
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Shops"
        description={`Every shop on ${BRAND_NAME}: its plan, its people and how much of the chat it used this month.`}
      />

      <Card>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div className="flex rounded-lg border border-gray-300 overflow-hidden text-sm w-fit" role="tablist">
            {filters.map((option) => (
              <button
                key={option.value || 'all'}
                type="button"
                role="tab"
                aria-selected={approval === option.value}
                onClick={() => {
                  setApproval(option.value);
                  setPage(1);
                }}
                className={`px-3 py-1.5 ${approval === option.value ? 'bg-blue-600 text-white' : 'bg-white text-gray-700 hover:bg-gray-50'}`}
              >
                {option.label}
              </button>
            ))}
          </div>
          <select
            value={state}
            onChange={(e) => {
              setState(e.target.value as SubscriptionState | '');
              setPage(1);
            }}
            aria-label="Billing state"
            className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm"
          >
            <option value="">Every billing state</option>
            {SubscriptionStateValues.map((value) => (
              <option key={value} value={value}>
                {SUBSCRIPTION_STATE_LABELS[value]}
              </option>
            ))}
          </select>
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search name, address or email"
            aria-label="Search shops"
            maxLength={100}
            className="w-72 rounded-lg border border-gray-300 px-3 py-1.5 text-sm"
          />
        </div>

        {error && (
          <div className="mb-4 px-4 py-3 rounded-lg text-sm bg-red-50 text-red-700 border border-red-200">{error}</div>
        )}

        {isLoading && !result ? (
          <p className="text-sm text-gray-500">Loading…</p>
        ) : !result || result.data.length === 0 ? (
          <EmptyState title="No shops" description={search ? `No shop matches “${search}”.` : 'No shop in this group.'} />
        ) : (
          <div className={`overflow-x-auto ${isLoading ? 'opacity-60' : ''}`}>
            <table className="min-w-full text-sm">
              <thead>
                <tr className="text-left text-gray-500 border-b border-gray-200">
                  <th className="py-2 pr-4 font-medium">Shop</th>
                  <th className="py-2 pr-4 font-medium">Owner</th>
                  <th className="py-2 pr-4 font-medium">Plan</th>
                  <th className="py-2 pr-4 font-medium">Chat this month</th>
                  <th className="py-2 pr-4 font-medium text-right">People</th>
                  <th className="py-2 pr-4 font-medium">Signed up</th>
                  <th className="py-2 font-medium">Last sign-in</th>
                </tr>
              </thead>
              <tbody>
                {result.data.map((shop) => (
                  <ShopRow
                    key={shop.id}
                    shop={shop}
                    onChangePlan={shop.id === user?.tenantId ? null : () => setPlanFor(shop)}
                  />
                ))}
              </tbody>
            </table>
            <Pagination meta={result.meta} onPageChange={setPage} disabled={isLoading} />
          </div>
        )}
      </Card>

      <RetentionSettingsCard />

      {planFor && (
        <ShopPlanModal
          shop={planFor}
          onClose={() => setPlanFor(null)}
          onSaved={() => {
            setPlanFor(null);
            setReload((value) => value + 1);
          }}
        />
      )}
    </div>
  );
}

function ShopRow({ shop, onChangePlan }: { shop: OwnerShop; onChangePlan: (() => void) | null }) {
  const plan = shopPlanText(shop.plan);
  const share = shop.chatAllowance === null ? null : usageShare(shop.chatMessages, shop.chatAllowance);
  return (
    <tr className="border-b border-gray-100 align-top">
      <td className="py-2 pr-4">
        <p className="font-medium text-gray-900">{shop.name}</p>
        <p className="text-gray-500">{shop.domain ?? shop.slug}</p>
        <div className="mt-1 flex gap-1">
          {shop.approval !== 'approved' && (
            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-800">
              {TENANT_APPROVAL_LABELS[shop.approval]}
            </span>
          )}
          {!shop.isActive && <span className="rounded bg-gray-200 px-1.5 py-0.5 text-xs text-gray-700">Deactivated</span>}
        </div>
      </td>
      <td className="py-2 pr-4 text-gray-700">
        {shop.owner ? (
          <>
            <p>
              {shop.owner.firstName} {shop.owner.lastName}
            </p>
            <p className="text-gray-500">{shop.owner.email}</p>
          </>
        ) : (
          <span className="text-gray-500">No owner</span>
        )}
      </td>
      <td className="py-2 pr-4 text-gray-700">
        <p>{plan.name}</p>
        {plan.state && <p className="text-xs text-gray-500">{plan.state}</p>}
        {plan.deal && <p className="text-xs text-gray-500 max-w-56">{plan.deal}</p>}
        {onChangePlan && (
          <button type="button" onClick={onChangePlan} className="text-blue-600 hover:text-blue-500">
            Change plan
          </button>
        )}
      </td>
      <td className="py-2 pr-4 text-gray-700 min-w-40">
        <p>{chatMessagesText(shop.chatMessages, shop.chatAllowance)}</p>
        {share && (
          <div
            className="mt-1 h-1.5 w-32 rounded bg-gray-200"
            role="meter"
            aria-label={`${shop.name}: chat used this month`}
            aria-valuenow={share.percent}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div className={`h-1.5 rounded ${share.color}`} style={{ width: `${share.percent}%` }} />
          </div>
        )}
      </td>
      <td className="py-2 pr-4 text-gray-700 text-right">{shop.people}</td>
      <td className="py-2 pr-4 text-gray-600 whitespace-nowrap">{new Date(shop.createdAt).toLocaleDateString('en-GB')}</td>
      <td className="py-2 text-gray-600 whitespace-nowrap">{lastActiveText(shop.lastActiveAt)}</td>
    </tr>
  );
}
