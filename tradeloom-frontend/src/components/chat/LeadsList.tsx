'use client';

import { useCallback, useEffect, useState } from 'react';
import { chatApi } from '@/lib/api';
import { Card, Pagination } from '@/components/ui';
import { LeadModal } from './LeadModal';
import { LEADS_CHANGED_EVENT, LEAD_STATUS_COLORS, LEAD_STATUS_LABELS, leadReason } from './chat-lead';
import type { ChatLeadListItem, ChatLeadStatus, PageMeta } from '@/types';

interface LeadsListProps {
  getToken: () => string | null;
  onError: (message: string) => void;
}

const message = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);
const FILTERS: { value: ChatLeadStatus | ''; label: string }[] = [
  { value: 'new', label: 'New' },
  { value: 'contacted', label: 'Contacted' },
  { value: 'booked', label: 'Booked' },
  { value: 'closed', label: 'Closed' },
  { value: '', label: 'All' },
];

/** The contact forms visitors sent from the chat, newest first; one opens in a window. */
export function LeadsList({ getToken, onError }: LeadsListProps) {
  const [status, setStatus] = useState<ChatLeadStatus | ''>('new');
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

  const requestKey = JSON.stringify({ status, page, reload });
  const isLoading = loadedKey !== requestKey;

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    chatApi
      .getLeads(token, { page, limit: 50, status: status || undefined })
      .then((answer) => {
        if (!cancelled) setResult({ rows: answer.data, meta: answer.meta });
      })
      .catch((err: unknown) => {
        if (!cancelled) onError(message(err, 'Failed to load the leads'));
      })
      .finally(() => {
        if (!cancelled) setLoadedKey(requestKey);
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, onError, page, requestKey, status]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map((filter) => (
          <button
            key={filter.label}
            onClick={() => {
              setStatus(filter.value);
              setPage(1);
            }}
            className={`px-3 py-1.5 text-sm rounded-full border ${
              status === filter.value
                ? 'border-indigo-600 bg-indigo-50 text-indigo-700 font-medium'
                : 'border-gray-300 text-gray-600 hover:bg-gray-50'
            }`}
          >
            {filter.label}
          </button>
        ))}
        {isLoading && <span className="text-sm text-gray-500">Loading…</span>}
      </div>

      <Card>
        {result && result.rows.length === 0 ? (
          <p className="p-6 text-sm text-gray-500 text-center">
            {status === 'new' ? 'No new leads.' : status ? 'No leads with this status.' : 'No leads yet.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-gray-50 text-left text-gray-600">
                <tr>
                  <th className="px-4 py-2 font-medium">Sent</th>
                  <th className="px-4 py-2 font-medium">Visitor</th>
                  <th className="px-4 py-2 font-medium">Question</th>
                  <th className="px-4 py-2 font-medium">Why the form</th>
                  <th className="px-4 py-2 font-medium">Status</th>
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
                        <div className="text-xs text-green-700 truncate">Booked: {row.bookedTime}</div>
                      ) : (
                        row.preferredTime && <div className="text-xs text-gray-500 truncate">Suits: {row.preferredTime}</div>
                      )}
                    </td>
                    <td className="px-4 py-2 text-gray-600">{leadReason(row.reason)}</td>
                    <td className="px-4 py-2">
                      <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${LEAD_STATUS_COLORS[row.status]}`}>
                        {LEAD_STATUS_LABELS[row.status]}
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
          getToken={getToken}
          onError={onError}
          onClose={closeLead}
          onChanged={leadChanged}
        />
      )}
    </div>
  );
}
