'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'use-intl';
import { tradeInApi } from '@/lib/api';
import { Card, Pagination } from '@/components/legacy';
import { RequestModal } from './RequestModal';
import { REQUEST_STATUSES, STATUS_COLORS, formatKr } from './trade-in-request';
import { useLocaleTag } from '@/i18n/use-locale-tag';
import { SHOP_TIME_ZONE } from '@/lib/shop-time';
import type { PageMeta, TradeInRequestListItem, TradeInRequestStatus } from '@/types';

interface RequestsTabProps {
  getToken: () => string | null;
  onError: (message: string) => void;
}

const message = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);

/** The store's sale baskets, newest first; one opens in a window to handle it. */
export function RequestsTab({ getToken, onError }: RequestsTabProps) {
  const t = useTranslations('tradeIn');
  const tc = useTranslations('common');
  const localeTag = useLocaleTag();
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
        if (!cancelled) onError(message(err, t('requests.loadFailed')));
      })
      .finally(() => {
        if (!cancelled) setLoadedKey(requestKey);
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, onError, page, requestKey, search, status, t]);

  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-600">
        {t('requests.intro')}
      </p>

      <div className="flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder={t('requests.searchPlaceholder')}
          className="w-72 px-3 py-2 text-sm border border-gray-300 rounded-lg"
          aria-label={t('requests.search')}
        />
        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as TradeInRequestStatus | '');
            setPage(1);
          }}
          className="px-3 py-2 text-sm border border-gray-300 rounded-lg"
          aria-label={t('requests.status')}
        >
          <option value="">{t('requests.allStatuses')}</option>
          {REQUEST_STATUSES.map((s) => (
            <option key={s} value={s}>
              {t(`status.${s}`)}
            </option>
          ))}
        </select>
        {isLoading && <span className="text-sm text-gray-500">{tc('loading')}</span>}
      </div>

      <Card>
        {result && result.rows.length === 0 ? (
          <p className="p-6 text-sm text-gray-500 text-center">
            {status || search ? t('requests.noneMatch') : t('requests.none')}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-gray-50 text-left text-gray-600">
                <tr>
                  <th className="px-4 py-2 font-medium">#</th>
                  <th className="px-4 py-2 font-medium">{t('requests.received')}</th>
                  <th className="px-4 py-2 font-medium">{t('requests.customer')}</th>
                  <th className="px-4 py-2 font-medium text-right">{t('requests.devices')}</th>
                  <th className="px-4 py-2 font-medium text-right">{t('requests.offer')}</th>
                  <th className="px-4 py-2 font-medium text-right">{t('requests.final')}</th>
                  <th className="px-4 py-2 font-medium">{t('requests.payout')}</th>
                  <th className="px-4 py-2 font-medium">{t('requests.status')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {result?.rows.map((row) => (
                  <tr key={row.id} onClick={() => setOpenId(row.id)} className="cursor-pointer hover:bg-gray-50">
                    <td className="px-4 py-2 font-medium text-indigo-700">{row.number}</td>
                    <td className="px-4 py-2 text-gray-600">{new Date(row.createdAt).toLocaleString(localeTag, { timeZone: SHOP_TIME_ZONE })}</td>
                    <td className="px-4 py-2">
                      {row.erasedAt ? (
                        <span className="text-gray-500 italic">{t('requests.erased')}</span>
                      ) : (
                        <>
                          <div>{row.customerName}</div>
                          <div className="text-xs text-gray-500">{row.email}</div>
                        </>
                      )}
                    </td>
                    <td className="px-4 py-2 text-right">{row.deviceCount}</td>
                    <td className="px-4 py-2 text-right">{formatKr(row.offerTotal, localeTag)}</td>
                    <td className="px-4 py-2 text-right">{row.finalTotal === null ? '–' : formatKr(row.finalTotal, localeTag)}</td>
                    <td className="px-4 py-2">{t(`payout.${row.payoutMethod}`)}</td>
                    <td className="px-4 py-2">
                      <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_COLORS[row.status]}`}>
                        {t(`status.${row.status}`)}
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
