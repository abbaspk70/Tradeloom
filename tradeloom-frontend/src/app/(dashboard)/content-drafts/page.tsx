'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'use-intl';
import { ContentChangeSetStatusValues } from '@tradeloom/contracts';
import { useAuth } from '@/contexts/AuthContext';
import { chatDraftApi, contentDraftApi, entityDraftApi, serviceDraftApi, tradeInDraftApi } from '@/lib/api';
import type {
  ChatChangeSetSummary,
  ContentChangeSetSummary,
  EntityChangeSetSummary,
  PageMeta,
  ServiceChangeSetSummary,
  TradeInChangeSetSummary,
} from '@/types';
import { Card, EmptyState, PageHeader, Pagination } from '@/components/legacy';
import { SetStatusBadge } from '@/components/content-drafts/DraftRow';
import { useLocaleTag } from '@/i18n/use-locale-tag';
import { SHOP_TIME_ZONE } from '@/lib/shop-time';

type StatusFilter = (typeof ContentChangeSetStatusValues)[number] | '';
/**
 * Page sets (node-service), service sets (service-service), entity and trade-in sets
 * (entity-service) and chat sets (chat-service) are listed apart
 */
type Kind = 'pages' | 'services' | 'entities' | 'trade-in' | 'chat';
const KINDS: Kind[] = ['pages', 'services', 'entities', 'trade-in', 'chat'];
/** The kind asked for when the shop has it, else its first (a chat-only shop's is chat) */
const kindOf = (param: string | null, kinds: Kind[]): Kind =>
  kinds.find((option) => option === param) ?? kinds[0] ?? 'pages';
const listPath = (kind: Kind) => (kind === 'pages' ? '/content-drafts' : `/content-drafts?kind=${kind}`);
const setPath = (kind: Kind, id: string) =>
  kind === 'pages' ? `/content-drafts/${id}` : `/content-drafts/${kind}/${id}`;

function pageOf(kind: Kind, token: string, query: { page: number; limit: number; status?: StatusFilter }) {
  const filter = { page: query.page, limit: query.limit, ...(query.status && { status: query.status }) };
  if (kind === 'services') return serviceDraftApi.getPage(token, filter);
  if (kind === 'entities') return entityDraftApi.getPage(token, filter);
  if (kind === 'trade-in') return tradeInDraftApi.getPage(token, filter);
  if (kind === 'chat') return chatDraftApi.getPage(token, filter);
  return contentDraftApi.getPage(token, filter);
}

export default function ContentDraftsPage() {
  const tc = useTranslations('common');
  return (
    <Suspense fallback={<p className="text-sm text-gray-500">{tc('loading')}</p>}>
      <ContentDrafts />
    </Suspense>
  );
}

/** Change sets the content agent drafted, newest first; waiting ones first by default. */
function ContentDrafts() {
  const t = useTranslations('drafts');
  const tc = useTranslations('common');
  const localeTag = useLocaleTag();
  const { getToken, user } = useAuth();
  // Only the kinds the shop's plan has; chat sets for admins, whose the Chat screens are
  const features = user?.features ?? [];
  const isAdmin = user?.role === 'TENANT_ADMIN' || user?.role === 'SUPER_ADMIN';
  const kinds = KINDS.filter((option) =>
    option === 'trade-in'
      ? features.includes('trade_in')
      : option === 'chat'
        ? features.includes('chat') && isAdmin
        : features.includes('catalog'),
  );
  const router = useRouter();
  const kind = kindOf(useSearchParams().get('kind'), kinds);
  const [status, setStatus] = useState<StatusFilter>('pending');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<{
    data: (
      | ContentChangeSetSummary
      | ServiceChangeSetSummary
      | EntityChangeSetSummary
      | TradeInChangeSetSummary
      | ChatChangeSetSummary
    )[];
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
    pageOf(kind, token, { page, limit: 25, status })
      .then((data) => {
        if (cancelled) return;
        setResult(data);
        setError('');
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : t('loadFailed'));
      })
      .finally(() => {
        if (!cancelled) setLoadedKey(requestKey);
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, kind, page, status, requestKey, t]);

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('title')}
        description={t('description')}
      />

      <Card>
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <div className="flex rounded-lg border border-gray-300 overflow-hidden text-sm" role="tablist">
            {kinds.map((option) => (
              <button
                key={option}
                type="button"
                role="tab"
                aria-selected={kind === option}
                onClick={() => {
                  setPage(1);
                  router.replace(listPath(option));
                }}
                className={`px-3 py-1.5 ${kind === option ? 'bg-blue-600 text-white' : 'bg-white text-gray-700 hover:bg-gray-50'}`}
              >
                {t(`kinds.${option}`)}
              </button>
            ))}
          </div>
          <label htmlFor="content-drafts-status" className="text-sm text-gray-600">{t('status')}</label>
          <select id="content-drafts-status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as StatusFilter);
              setPage(1);
            }}
            className="px-3 py-1.5 border border-gray-300 rounded-lg text-sm"
          >
            <option value="">{tc('all')}</option>
            {ContentChangeSetStatusValues.map((value) => (
              <option key={value} value={value}>
                {t(`setStatus.${value}`)}
              </option>
            ))}
          </select>
        </div>

        {error && (
          <div className="mb-4 px-4 py-3 rounded-lg text-sm bg-red-50 text-red-700 border border-red-200">{error}</div>
        )}

        {isLoading && !result ? (
          <p className="text-sm text-gray-500">{tc('loading')}</p>
        ) : !result || result.data.length === 0 ? (
          <EmptyState title={t('emptyTitle')} description={t('emptyDescription')} />
        ) : (
          <div className={isLoading ? 'opacity-60' : ''}>
            <table className="min-w-full text-sm">
              <thead>
                <tr className="text-left text-gray-500 border-b border-gray-200">
                  <th className="py-2 pr-4 font-medium">{t('columns.set')}</th>
                  <th className="py-2 pr-4 font-medium">{t('columns.drafts')}</th>
                  <th className="py-2 pr-4 font-medium">{t('columns.drafted')}</th>
                  <th className="py-2 font-medium">{t('columns.status')}</th>
                </tr>
              </thead>
              <tbody>
                {result.data.map((set) => (
                  <tr key={set.id} className="border-b border-gray-100 align-top">
                    <td className="py-2 pr-4">
                      <Link href={setPath(kind, set.id)} className="font-medium text-blue-700 hover:underline">
                        {set.title}
                      </Link>
                      <p className="text-gray-500 line-clamp-2">{set.summary}</p>
                    </td>
                    <td className="py-2 pr-4 text-gray-600">{set.draftCount}</td>
                    <td className="py-2 pr-4 text-gray-600 whitespace-nowrap">
                      {new Date(set.createdAt).toLocaleString(localeTag, { timeZone: SHOP_TIME_ZONE })}
                    </td>
                    <td className="py-2">
                      <SetStatusBadge status={set.status} />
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
