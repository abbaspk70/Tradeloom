'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'use-intl';
import { chatApi } from '@/lib/api';
import { Card, Pagination } from '@/components/legacy';
import { ConversationModal } from './ConversationModal';
import { formatChatTime } from './ConversationMessages';
import { useLeadLabels } from './use-lead-labels';
import type { ChatConversationFilter, ChatConversationListItem, PageMeta } from '@/types';

interface ConversationsListProps {
  getToken: () => string | null;
  onError: (message: string) => void;
}

const message = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);
// Labels and empty texts: the messages conversations.filter.<key> and conversations.empty.<key>
const FILTERS = [
  { value: '', key: 'all' },
  { value: 'not_answered', key: 'not_answered' },
  { value: 'handed_off', key: 'handed_off' },
  { value: 'disliked', key: 'disliked' },
] as const satisfies readonly { value: ChatConversationFilter | ''; key: string }[];

/** The website's conversations, latest message first; one opens in a window. */
export function ConversationsList({ getToken, onError }: ConversationsListProps) {
  const t = useTranslations('conversations');
  const tc = useTranslations('common');
  const labels = useLeadLabels();
  const [filter, setFilter] = useState<ChatConversationFilter | ''>('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  // Bumped after a delete so the page is read again
  const [reload, setReload] = useState(0);
  const [result, setResult] = useState<{ rows: ChatConversationListItem[]; meta: PageMeta } | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const close = useCallback(() => setOpenId(null), []);
  const deleted = useCallback(() => {
    setOpenId(null);
    setReload((count) => count + 1);
  }, []);

  // Typing waits 300 ms before searching; a new search starts at page 1
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const requestKey = JSON.stringify({ filter, search, page, reload });
  const isLoading = loadedKey !== requestKey;

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    chatApi
      .getConversations(token, { page, limit: 50, filter: filter || undefined, search: search || undefined })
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
  }, [getToken, onError, page, requestKey, filter, search, t]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map((option) => (
          <button
            key={option.key}
            onClick={() => {
              setFilter(option.value);
              setPage(1);
            }}
            className={`px-3 py-1.5 text-sm rounded-full border ${
              filter === option.value
                ? 'border-indigo-600 bg-indigo-50 text-indigo-700 font-medium'
                : 'border-gray-300 text-gray-600 hover:bg-gray-50'
            }`}
          >
            {t(`filter.${option.key}`)}
          </button>
        ))}
        {isLoading && <span className="text-sm text-gray-500">{tc('loading')}</span>}
        <input
          type="search"
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
          placeholder={t('searchPlaceholder')}
          aria-label={t('searchLabel')}
          className="ml-auto w-72 rounded-md border border-gray-300 px-3 py-1.5 text-sm"
        />
      </div>

      <Card>
        {result && result.rows.length === 0 ? (
          <p className="p-6 text-sm text-gray-500 text-center">
            {search ? t('noneContaining', { search }) : t(`empty.${FILTERS.find((option) => option.value === filter)?.key ?? 'all'}`)}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-gray-50 text-left text-gray-600">
                <tr>
                  <th className="px-4 py-2 font-medium">{t('lastMessage')}</th>
                  <th className="px-4 py-2 font-medium">{t('firstQuestion')}</th>
                  <th className="px-4 py-2 font-medium text-right">{t('messages')}</th>
                  <th className="px-4 py-2 font-medium">{t('outcome')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {result?.rows.map((row) => (
                  <tr key={row.id} onClick={() => setOpenId(row.id)} className="cursor-pointer hover:bg-gray-50">
                    <td className="px-4 py-2 text-gray-600 whitespace-nowrap">{formatChatTime(row.lastMessageAt)}</td>
                    <td className="px-4 py-2 max-w-md truncate text-indigo-700" title={row.firstMessage ?? ''}>
                      {row.firstMessage ?? '—'}
                    </td>
                    <td className="px-4 py-2 text-right text-gray-600">{row.messageCount}</td>
                    <td className="px-4 py-2">
                      <div className="flex flex-wrap gap-1">
                        {row.notAnsweredCount > 0 && (
                          <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-800">
                            {t('notAnsweredCount', { count: row.notAnsweredCount })}
                          </span>
                        )}
                        {row.handedOff && (
                          <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800">
                            {t('filter.handed_off')}
                          </span>
                        )}
                        {row.lead && (
                          <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-700">
                            {t('leadStatus', { status: labels.status(row.lead.status) })}
                          </span>
                        )}
                      </div>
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
        <ConversationModal
          key={openId}
          id={openId}
          getToken={getToken}
          onError={onError}
          onClose={close}
          onDeleted={deleted}
        />
      )}
    </div>
  );
}
