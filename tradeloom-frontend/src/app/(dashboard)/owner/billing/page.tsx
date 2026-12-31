'use client';

import { BRAND_NAME } from '@tradeloom/brand';
import { useEffect, useState } from 'react';
import { SUBSCRIPTION_STATE_LABELS } from '@tradeloom/contracts';
import { useAuth } from '@/contexts/AuthContext';
import { ownerApi } from '@/lib/api';
import type { OwnerBilling, OwnerPayingShop, PageMeta } from '@/types';
import { Card, EmptyState, PageHeader, Pagination } from '@/components/legacy';
import { formatAmount } from '@/lib/plan-prices';
import { CompanyDetailsCard } from '@/components/owner/CompanyDetailsCard';
import {
  dateText,
  incomeTotals,
  keptExcludingVat,
  monthLabel,
  payingStateText,
  paysText,
} from '@/components/owner/billing-overview';

/**
 * Tradeloom's income and who pays (docs/design/billing.md § 1, B6c): what Stripe reported
 * paid per month and currency, what paying shops bring each month, failed payments and
 * cancellations, and every shop with a running subscription. The operator (super admin) only.
 */
export default function OwnerBillingPage() {
  const { getToken, user } = useAuth();
  const [billing, setBilling] = useState<OwnerBilling | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    ownerApi
      .getBilling(token)
      .then((data) => {
        if (!cancelled) setBilling(data);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Billing could not be loaded');
      });
    return () => {
      cancelled = true;
    };
  }, [getToken]);

  if (user && user.role !== 'SUPER_ADMIN') {
    return <EmptyState title="Not available" description={`Billing is for ${BRAND_NAME}'s operator.`} />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Billing"
        description="What shops paid, as Stripe reported it, and who pays what. Amounts per currency; months on Swedish time."
      />
      {error && (
        <div className="px-4 py-3 rounded-lg text-sm bg-red-50 text-red-700 border border-red-200">{error}</div>
      )}
      {!billing && !error && <p className="text-sm text-gray-500">Loading…</p>}
      {billing && (
        <>
          {billing.payments === 'off' && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              Payments are off on this server: no shop can pay yet.
            </p>
          )}
          {billing.payments === 'test' && (
            <p className="text-sm text-amber-700">Stripe test mode: these amounts are not real money.</p>
          )}
          <Summary billing={billing} />
          <Income billing={billing} />
          <Attention billing={billing} />
          <Paying />
        </>
      )}
      <CompanyDetailsCard />
    </div>
  );
}

function Summary({ billing }: { billing: OwnerBilling }) {
  const totals = incomeTotals(billing.income);
  return (
    <div className="grid gap-4 md:grid-cols-3">
      <Card>
        <h2 className="text-sm font-medium text-gray-500">Each month now</h2>
        {billing.recurring.length === 0 ? (
          <p className="mt-1 text-gray-700">No shop pays yet</p>
        ) : (
          billing.recurring.map((line) => (
            <p key={line.currency} className="mt-1 text-gray-900">
              <span className="text-xl font-semibold">{formatAmount(line.monthly, line.currency)}</span>
              <span className="text-sm text-gray-500">
                {' '}
                excl. VAT · {line.subscriptions} {line.subscriptions === 1 ? 'subscription' : 'subscriptions'}
              </span>
            </p>
          ))
        )}
        <p className="mt-2 text-xs text-gray-500">Paying and failed payments; a yearly price counts as a twelfth.</p>
      </Card>
      <Card>
        <h2 className="text-sm font-medium text-gray-500">Paid in the last 12 months</h2>
        {totals.length === 0 ? (
          <p className="mt-1 text-gray-700">Nothing paid yet</p>
        ) : (
          totals.map((total) => (
            <p key={total.currency} className="mt-1 text-gray-900">
              <span className="text-xl font-semibold">{formatAmount(total.excludingVat, total.currency)}</span>
              <span className="text-sm text-gray-500"> excl. VAT ({formatAmount(total.paid, total.currency)} paid, refunds taken off)</span>
            </p>
          ))
        )}
      </Card>
      <Card>
        <h2 className="text-sm font-medium text-gray-500">Shops</h2>
        <ul className="mt-1 space-y-0.5 text-sm text-gray-700">
          {billing.states
            .filter((line) => line.shops > 0)
            .map((line) => (
              <li key={line.state} className="flex justify-between gap-4">
                <span>{SUBSCRIPTION_STATE_LABELS[line.state]}</span>
                <span className="text-gray-900">{line.shops}</span>
              </li>
            ))}
        </ul>
      </Card>
    </div>
  );
}

function Income({ billing }: { billing: OwnerBilling }) {
  return (
    <Card>
      <h2 className="text-lg font-semibold text-gray-900">Income per month</h2>
      <p className="mb-3 text-sm text-gray-500">Paid invoices Stripe reported, VAT included; refunds are taken off with their VAT. The last 12 months.</p>
      {billing.income.length === 0 ? (
        <p className="text-sm text-gray-500">No payments yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="text-left text-gray-500 border-b border-gray-200">
                <th className="py-2 pr-4 font-medium">Month</th>
                <th className="py-2 pr-4 font-medium text-right">Plans</th>
                <th className="py-2 pr-4 font-medium text-right">Extra messages</th>
                <th className="py-2 pr-4 font-medium text-right">Refunded</th>
                <th className="py-2 pr-4 font-medium text-right">VAT in it</th>
                <th className="py-2 pr-4 font-medium text-right">Excl. VAT</th>
                <th className="py-2 font-medium text-right">Payments</th>
              </tr>
            </thead>
            <tbody>
              {billing.income.map((line) => (
                <tr key={`${line.month}|${line.currency}`} className="border-b border-gray-100">
                  <td className="py-2 pr-4 text-gray-900">
                    {monthLabel(line.month)} <span className="text-gray-500">{line.currency}</span>
                  </td>
                  <td className="py-2 pr-4 text-right">{formatAmount(line.plans, line.currency)}</td>
                  <td className="py-2 pr-4 text-right">{formatAmount(line.packs, line.currency)}</td>
                  <td className="py-2 pr-4 text-right text-red-700">
                    {line.refunded > 0 ? `−${formatAmount(line.refunded, line.currency)}` : '—'}
                  </td>
                  <td className="py-2 pr-4 text-right text-gray-500">{formatAmount(line.tax, line.currency)}</td>
                  <td className="py-2 pr-4 text-right text-gray-900">
                    {formatAmount(keptExcludingVat(line), line.currency)}
                  </td>
                  <td className="py-2 text-right">{line.payments}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function Attention({ billing }: { billing: OwnerBilling }) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card>
        <h2 className="text-lg font-semibold text-gray-900">Failed payments</h2>
        <p className="mb-3 text-sm text-gray-500">Stripe retries the card; when the grace days end, the plan ends.</p>
        {billing.failing.length === 0 ? (
          <p className="text-sm text-gray-500">None.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {billing.failing.map((shop) => (
              <li key={shop.tenantId}>
                <p className="text-gray-900">
                  {shop.name} <span className="text-gray-500">· {shop.plan}, {paysText(shop.price)}</span>
                </p>
                <p className="text-xs text-red-700">
                  {shop.since ? `Failed since ${dateText(shop.since)}` : 'Failed'}
                  {shop.graceEndsAt && ` · ends ${dateText(shop.graceEndsAt)} unless paid`}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card>
        <h2 className="text-lg font-semibold text-gray-900">Cancelled</h2>
        <p className="mb-3 text-sm text-gray-500">Cancelled in Stripe&apos;s portal: the plan runs until the period ends.</p>
        {billing.cancelling.length === 0 ? (
          <p className="text-sm text-gray-500">None.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {billing.cancelling.map((shop) => (
              <li key={shop.tenantId}>
                <p className="text-gray-900">
                  {shop.name} <span className="text-gray-500">· {shop.plan}, {paysText(shop.price)}</span>
                </p>
                <p className="text-xs text-gray-500">{shop.periodEnd ? `Ends ${dateText(shop.periodEnd)}` : 'Ends at the period’s end'}</p>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function Paying() {
  const { getToken } = useAuth();
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<{ data: OwnerPayingShop[]; meta: PageMeta } | null>(null);
  const [error, setError] = useState('');
  const requestKey = `${search}|${page}`;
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
      .getPaying(token, { search: search || undefined, page, limit: 50 })
      .then((data) => {
        if (cancelled) return;
        setResult(data);
        setError('');
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'The paying shops could not be loaded');
      })
      .finally(() => {
        if (!cancelled) setLoadedKey(requestKey);
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, search, page, requestKey]);

  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">Who pays what</h2>
          <p className="text-sm text-gray-500">Shops with a Stripe subscription, by name; prices excl. VAT.</p>
        </div>
        <input
          type="search"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="Search shop name"
          aria-label="Search paying shops"
          maxLength={100}
          className="w-64 rounded-lg border border-gray-300 px-3 py-1.5 text-sm"
        />
      </div>
      {error && (
        <div className="mb-4 px-4 py-3 rounded-lg text-sm bg-red-50 text-red-700 border border-red-200">{error}</div>
      )}
      {isLoading && !result ? (
        <p className="text-sm text-gray-500">Loading…</p>
      ) : !result || result.data.length === 0 ? (
        <p className="text-sm text-gray-500">{search ? `No paying shop matches “${search}”.` : 'No shop pays yet.'}</p>
      ) : (
        <div className={`overflow-x-auto ${isLoading ? 'opacity-60' : ''}`}>
          <table className="min-w-full text-sm">
            <thead>
              <tr className="text-left text-gray-500 border-b border-gray-200">
                <th className="py-2 pr-4 font-medium">Shop</th>
                <th className="py-2 pr-4 font-medium">Plan</th>
                <th className="py-2 pr-4 font-medium">Pays</th>
                <th className="py-2 pr-4 font-medium">State</th>
                <th className="py-2 font-medium">Next payment</th>
              </tr>
            </thead>
            <tbody>
              {result.data.map((shop) => (
                <tr key={shop.tenantId} className="border-b border-gray-100 align-top">
                  <td className="py-2 pr-4 text-gray-900">{shop.name}</td>
                  <td className="py-2 pr-4 text-gray-700">{shop.plan}</td>
                  <td className="py-2 pr-4 text-gray-700">
                    {paysText(shop.price)}
                    {shop.ownPrice && <span className="ml-1 text-xs text-gray-500">(own price)</span>}
                  </td>
                  <td className={`py-2 pr-4 ${shop.state === 'past_due' ? 'text-red-700' : 'text-gray-700'}`}>
                    {payingStateText(shop)}
                  </td>
                  <td className="py-2 text-gray-700">
                    {shop.cancelAtPeriodEnd || !shop.currentPeriodEnd ? '—' : dateText(shop.currentPeriodEnd)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pagination meta={result.meta} onPageChange={setPage} disabled={isLoading} />
        </div>
      )}
    </Card>
  );
}
