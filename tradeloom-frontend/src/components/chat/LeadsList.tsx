'use client';

import { useTranslations } from 'use-intl';

import { useCallback, useEffect, useState } from 'react';
import { chatApi, locationApi } from '@/lib/api';
import { Card, Pagination } from '@/components/legacy';
import { LeadModal } from './LeadModal';
import { LEADS_CHANGED_EVENT, LEAD_STATUS_COLORS, locationName } from './chat-lead';
import { useLeadLabels } from './use-lead-labels';
import type { ChatLeadListItem, ChatLeadStatus, PageMeta, ShopLocation } from '@/types';

interface LeadsListProps {
  getToken: () => string | null;
  onError: (message: string) => void;
}

const message = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);
// The status filters in order; '' is All
const FILTERS: (ChatLeadStatus | '')[] = ['new', 'contacted', 'booked', 'closed', ''];

/** The contact forms visitors sent from the chat, newest first; one opens in a window. */
export function LeadsList({ getToken, onError }: LeadsListProps) {
  const t = useTranslations('leads');
  const tc = useTranslations('common');
  const labels = useLeadLabels();
  const [status, setStatus] = useState<ChatLeadStatus | ''>('new');
  // A shop with several locations filters by one and sees each lead's
  const [locations, setLocations] = useState<ShopLocation[]>([]);
  const [locationId, setLocationId] = useState('');
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [result, setResult] = useState<{ rows: ChatLeadListItem[]; meta: PageMeta } | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  // Stable, so the open window does not load its lead again on every list render
  const closeLead = useCallback(() => setOpenId(null), []);
  const leadChanged = useCallback(() => {
    setReload((n) => n + 1);
    window.dispatchEvent(new Event(LEADS_CHANGED_EVENT));
  }, []);

  const requestKey = JSON.stringify({ status, locationId, page, reload });
  const several = locations.length > 1;

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    locationApi
      .getAll(token)
      .then((loaded) => {
        if (!cancelled) setLocations(loaded);
      })
      .catch((err: unknown) => {
        if (!cancelled) onError(message(err, t('loadLocationsFailed')));
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, onError, t]);
  const isLoading = loadedKey !== requestKey;

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    chatApi
      .getLeads(token, { page, limit: 50, status: status || undefined, locationId: locationId || undefined })
      .then((answer) => {
        if (!cancelled) setResult({ rows: answer.data, meta: answer.meta });
      })
      .catch((err: unknown) => {
        if (!cancelled) onError(message(err, t('loadFailed')));
      })
      .finally(() => {
        if (!cancelled) setLoadedKey(requestKey);
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, locationId, onError, page, requestKey, status, t]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map((filter) => (
          <button
            key={filter || 'all'}
            onClick={() => {
              setStatus(filter);
              setPage(1);
            }}
            className={`px-3 py-1.5 text-sm rounded-full border ${
              status === filter
                ? 'border-indigo-600 bg-indigo-50 text-indigo-700 font-medium'
                : 'border-gray-300 text-gray-600 hover:bg-gray-50'
            }`}
          >
            {filter ? labels.status(filter) : tc('all')}
          </button>
        ))}
        {several && (
          <select
            aria-label={tc('location')}
            value={locationId}
            onChange={(e) => {
              setLocationId(e.target.value);
              setPage(1);
            }}
            className="rounded-md border border-gray-300 px-2 py-1.5 text-sm text-gray-700"
          >
            <option value="">{tc('allLocations')}</option>
            {locations.map((location) => (
              <option key={location.id} value={location.id}>
                {location.name}
              </option>
            ))}
          </select>
        )}
        {isLoading && <span className="text-sm text-gray-500">{tc('loading')}</span>}
      </div>

      <Card>
        {result && result.rows.length === 0 ? (
          <p className="p-6 text-sm text-gray-500 text-center">
            {locationId
              ? t('noneForLocation')
              : status === 'new'
                ? t('noneNew')
                : status
                  ? t('noneWithStatus')
                  : t('none')}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-gray-50 text-left text-gray-600">
                <tr>
                  <th className="px-4 py-2 font-medium">{t('sent')}</th>
                  <th className="px-4 py-2 font-medium">{t('visitor')}</th>
                  <th className="px-4 py-2 font-medium">{t('question')}</th>
                  {several && <th className="px-4 py-2 font-medium">{tc('location')}</th>}
                  <th className="px-4 py-2 font-medium">{t('whyForm')}</th>
                  <th className="px-4 py-2 font-medium">{t('statusColumn')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {result?.rows.map((row) => (
                  <tr key={row.id} onClick={() => setOpenId(row.id)} className="cursor-pointer hover:bg-gray-50">
                    <td className="px-4 py-2 text-gray-600 whitespace-nowrap">
                      {new Date(row.createdAt).toLocaleString('sv-SE', { dateStyle: 'short', timeStyle: 'short' })}
                    </td>
                    <td className="px-4 py-2">
                      <div className="font-medium text-indigo-700">{row.name}</div>
                      <div className="text-xs text-gray-500">{[row.email, row.phone].filter(Boolean).join(' · ')}</div>
                    </td>
                    <td className="px-4 py-2 max-w-md truncate" title={row.question}>
                      {row.question}
                      {row.bookedTime ? (
                        <div className="text-xs text-green-700 truncate">{t('bookedTime', { time: row.bookedTime })}</div>
                      ) : (
                        row.preferredTime && <div className="text-xs text-gray-500 truncate">{t('suits', { time: row.preferredTime })}</div>
                      )}
                    </td>
                    {several && (
                      <td className="px-4 py-2 text-gray-600">{locationName(locations, row.locationId) ?? '–'}</td>
                    )}
                    <td className="px-4 py-2 text-gray-600">{labels.reason(row.reason)}</td>
                    <td className="px-4 py-2">
                      <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${LEAD_STATUS_COLORS[row.status]}`}>
                        {labels.status(row.status)}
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
        <LeadModal
          key={openId}
          id={openId}
          locations={locations}
          getToken={getToken}
          onError={onError}
          onClose={closeLead}
          onChanged={leadChanged}
        />
      )}
    </div>
  );
}
