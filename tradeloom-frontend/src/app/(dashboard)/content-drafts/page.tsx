'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ContentChangeSetStatusValues } from '@tradeloom/contracts';
import { useAuth } from '@/contexts/AuthContext';
import { contentDraftApi, serviceDraftApi } from '@/lib/api';
import type { ContentChangeSetSummary, PageMeta, ServiceChangeSetSummary } from '@/types';
import { Card, EmptyState, PageHeader, Pagination } from '@/components/ui';
import { SET_STATUS, StatusBadge } from '@/components/content-drafts/DraftRow';

type StatusFilter = (typeof ContentChangeSetStatusValues)[number] | '';
/** Page sets (node-service) and service sets (service-service) are listed apart */
type Kind = 'pages' | 'services';
const KINDS: { kind: Kind; label: string }[] = [
  { kind: 'pages', label: 'Pages' },
  { kind: 'services', label: 'Services' },
];

export default function ContentDraftsPage() {
  return (
    <Suspense fallback={<p className="text-sm text-gray-500">Loading…</p>}>
      <ContentDrafts />
    </Suspense>
  );
}

/** Change sets the content agent drafted, newest first; waiting ones first by default. */
function ContentDrafts() {
  const { getToken } = useAuth();
  const router = useRouter();
  const kind: Kind = useSearchParams().get('kind') === 'services' ? 'services' : 'pages';
  const [status, setStatus] = useState<StatusFilter>('pending');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<{
    data: (ContentChangeSetSummary | ServiceChangeSetSummary)[];
    meta: PageMeta;
  } | null>(null);
  const [error, setError] = useState('');
  const requestKey = `${kind}|${status}|${page}`;
  const [loadedKey, setLoadedKey] = useState('');
  const isLoading = loadedKey !== requestKey;

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    const query = { page, limit: 25, ...(status && { status }) };
    (kind === 'services' ? serviceDraftApi.getPage(token, query) : contentDraftApi.getPage(token, query))
      .then((data) => {
        if (cancelled) return;
        setResult(data);
        setError('');
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'The drafts could not be loaded');
      })
      .finally(() => {
        if (!cancelled) setLoadedKey(requestKey);
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, kind, page, status, requestKey]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Drafts"
        description="Change sets drafted by the content agent: pages, and services with their prices and texts. Nothing changes in Tradeloom or the store until an admin approves a set."
      />

      <Card>
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <div className="flex rounded-lg border border-gray-300 overflow-hidden text-sm" role="tablist">
            {KINDS.map((option) => (
              <button
                key={option.kind}
                type="button"
                role="tab"
                aria-selected={kind === option.kind}
                onClick={() => {
                  setPage(1);
                  router.replace(option.kind === 'services' ? '/content-drafts?kind=services' : '/content-drafts');
                }}
                className={`px-3 py-1.5 ${kind === option.kind ? 'bg-blue-600 text-white' : 'bg-white text-gray-700 hover:bg-gray-50'}`}
              >
                {option.label}
              </button>
            ))}
          </div>
          <label className="text-sm text-gray-600">Status</label>
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as StatusFilter);
              setPage(1);
            }}
            className="px-3 py-1.5 border border-gray-300 rounded-lg text-sm"
          >
            <option value="">All</option>
            {ContentChangeSetStatusValues.map((value) => (
              <option key={value} value={value}>
                {SET_STATUS[value].label}
              </option>
            ))}
          </select>
        </div>

        {error && (
          <div className="mb-4 px-4 py-3 rounded-lg text-sm bg-red-50 text-red-700 border border-red-200">{error}</div>
        )}

        {isLoading && !result ? (
          <p className="text-sm text-gray-500">Loading…</p>
        ) : !result || result.data.length === 0 ? (
          <EmptyState title="No change sets" description="Drafts the content agent sends appear here." />
        ) : (
          <div className={isLoading ? 'opacity-60' : ''}>
            <table className="min-w-full text-sm">
              <thead>
                <tr className="text-left text-gray-500 border-b border-gray-200">
                  <th className="py-2 pr-4 font-medium">Change set</th>
                  <th className="py-2 pr-4 font-medium">Drafts</th>
                  <th className="py-2 pr-4 font-medium">Drafted</th>
                  <th className="py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {result.data.map((set) => (
                  <tr key={set.id} className="border-b border-gray-100 align-top">
                    <td className="py-2 pr-4">
                      <Link href={kind === 'services' ? `/content-drafts/services/${set.id}` : `/content-drafts/${set.id}`} className="font-medium text-blue-700 hover:underline">
                        {set.title}
                      </Link>
                      <p className="text-gray-500 line-clamp-2">{set.summary}</p>
                    </td>
                    <td className="py-2 pr-4 text-gray-600">{set.draftCount}</td>
                    <td className="py-2 pr-4 text-gray-600 whitespace-nowrap">
                      {new Date(set.createdAt).toLocaleString()}
                    </td>
                    <td className="py-2">
                      <StatusBadge {...SET_STATUS[set.status]} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pagination meta={result.meta} onPageChange={setPage} disabled={isLoading} />
          </div>
        )}
      </Card>
    </div>
  );
}
