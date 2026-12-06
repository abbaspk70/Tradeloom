'use client';

import { useCallback, useEffect, useState } from 'react';
import { tradeInApi } from '@/lib/api';
import { Card, Pagination } from '@/components/ui';
import { RequestModal } from './RequestModal';
import { PAYOUT_LABELS, STATUS_COLORS, STATUS_LABELS, formatKr } from './trade-in-request';
import type { PageMeta, TradeInRequestListItem, TradeInRequestStatus } from '@/types';

interface RequestsTabProps {
  getToken: () => string | null;
  onError: (message: string) => void;
}

const message = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);
const STATUSES = Object.keys(STATUS_LABELS) as TradeInRequestStatus[];

/** The store's sale baskets, newest first; one opens in a window to handle it. */
export function RequestsTab({ getToken, onError }: RequestsTabProps) {
  const [status, setStatus] = useState<TradeInRequestStatus | ''>('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [result, setResult] = useState<{ rows: TradeInRequestListItem[]; meta: PageMeta } | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  // Stable, so the open window does not load its request again on every list render
  const closeRequest = useCallback(() => setOpenId(null), []);
  const requestChanged = useCallback(() => setReload((n) => n + 1), []);

  // Searching waits until typing pauses
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const requestKey = JSON.stringify({ status, search, page, reload });
  const isLoading = loadedKey !== requestKey;

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    tradeInApi
      .getRequests(token, { page, limit: 50, status: status || undefined, search: search || undefined })
      .then((answer) => {
        if (!cancelled) setResult({ rows: answer.data, meta: answer.meta });
      })
      .catch((err: unknown) => {
        if (!cancelled) onError(message(err, 'Failed to load the trade-in requests'));
      })
      .finally(() => {
        if (!cancelled) setLoadedKey(requestKey);
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, onError, page, requestKey, search, status]);

  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-600">
        Sale baskets customers send from the store. The offer is what Tradeloom calculated when the request arrived;
        set each device&apos;s final price after checking it. Name, contact, address and payout details are erased 3
        months after a request is paid or returned.
      </p>

      <div className="flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="Number, name, email or phone"
          className="w-72 px-3 py-2 text-sm border border-gray-300 rounded-lg"
          aria-label="Search requests"
        />
        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as TradeInRequestStatus | '');
            setPage(1);
          }}
          className="px-3 py-2 text-sm border border-gray-300 rounded-lg"
          aria-label="Status"
        >
          <option value="">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABELS[s]}
            </option>
          ))}
        </select>
        {isLoading && <span className="text-sm text-gray-500">Loading…</span>}
      </div>

      <Card>
        {result && result.rows.length === 0 ? (
          <p className="p-6 text-sm text-gray-500 text-center">
            {status || search ? 'No requests match.' : 'No trade-in requests yet.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-gray-50 text-left text-gray-600">
                <tr>
                  <th className="px-4 py-2 font-medium">#</th>
                  <th className="px-4 py-2 font-medium">Received</th>
                  <th className="px-4 py-2 font-medium">Customer</th>
                  <th className="px-4 py-2 font-medium text-right">Devices</th>
                  <th className="px-4 py-2 font-medium text-right">Offer</th>
                  <th className="px-4 py-2 font-medium text-right">Final</th>
                  <th className="px-4 py-2 font-medium">Payout</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {result?.rows.map((row) => (
                  <tr key={row.id} onClick={() => setOpenId(row.id)} className="cursor-pointer hover:bg-gray-50">
                    <td className="px-4 py-2 font-medium text-indigo-700">{row.number}</td>
                    <td className="px-4 py-2 text-gray-600">{new Date(row.createdAt).toLocaleString('sv-SE')}</td>
                    <td className="px-4 py-2">
                      {row.erasedAt ? (
                        <span className="text-gray-400 italic">Erased</span>
                      ) : (
                        <>
                          <div>{row.customerName}</div>
                          <div className="text-xs text-gray-500">{row.email}</div>
                        </>
                      )}
                    </td>
                    <td className="px-4 py-2 text-right">{row.deviceCount}</td>
                    <td className="px-4 py-2 text-right">{formatKr(row.offerTotal)}</td>
                    <td className="px-4 py-2 text-right">{row.finalTotal === null ? '–' : formatKr(row.finalTotal)}</td>
                    <td className="px-4 py-2">{PAYOUT_LABELS[row.payoutMethod]}</td>
                    <td className="px-4 py-2">
                      <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_COLORS[row.status]}`}>
                        {STATUS_LABELS[row.status]}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {result && (
          <div className="px-4 pb-4">
            <Pagination meta={result.meta} onPageChange={setPage} disabled={isLoading} />
          </div>
        )}
      </Card>

      {openId && (
        <RequestModal
          key={openId}
          id={openId}
          getToken={getToken}
          onError={onError}
          onClose={closeRequest}
          onChanged={requestChanged}
        />
      )}
    </div>
  );
}
