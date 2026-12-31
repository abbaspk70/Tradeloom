'use client';

import type { ChatConversationListItem } from '@tradeloom/contracts';
import { MessagesSquare, Search, SearchX } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'use-intl';
import { formatChatTime } from '@/components/chat/ConversationMessages';
import { useLeadLabels } from '@/components/chat/use-lead-labels';
import { Page } from '@/components/frame/Page';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/empty-state';
import { FilterGroup, FilterGroupItem } from '@/components/ui/filter-group';
import { Input } from '@/components/ui/input';
import { useLocaleTag } from '@/i18n/use-locale-tag';
import { useListState } from '@/lib/use-list-state';
import { ConversationSheet } from './ConversationSheet';
import { CONVERSATION_FILTERS, CONVERSATIONS_LIST } from './conversations-list';
import { useConversationsPage } from './use-conversations';

// Typing waits this long before the search goes into the address and the API is asked
const SEARCH_DELAY_MS = 300;

/**
 * Konversationer (docs/design/chatbot.md, the shop's screens; dashboard-redesign.md step 4d):
 * the website's conversations, latest message first; filter, search, page and the open
 * conversation are in the address.
 */
export function ConversationsScreen() {
  const t = useTranslations('conversations');
  const locale = useLocaleTag();
  const { state, change, href } = useListState(CONVERSATIONS_LIST);
  const conversations = useConversationsPage(state);

  const columns = useMemo<DataTableColumn<ChatConversationListItem>[]>(
    () => [
      {
        id: 'first',
        header: t('columns.first'),
        className: 'max-w-md',
        cell: (row) => <span className="line-clamp-2 font-medium text-foreground">{row.firstMessage ?? t('noFirstMessage')}</span>,
      },
      { id: 'messages', header: t('columns.messages'), className: 'text-right tabular-nums', cell: (row) => row.messageCount },
      { id: 'outcome', header: t('columns.outcome'), cell: (row) => <Outcome row={row} /> },
      { id: 'last', header: t('columns.last'), className: 'whitespace-nowrap text-muted-foreground', cell: (row) => formatChatTime(row.lastMessageAt, locale) },
    ],
    [locale, t],
  );

  const clear = () => change({ filter: CONVERSATIONS_LIST.filter.default, search: '' });
  const empty = state.search ? (
    <EmptyState
      icon={SearchX}
      title={t('empty.search', { search: state.search })}
      action={
        <Button variant="outline" onClick={clear}>
          {t('empty.clear')}
        </Button>
      }
    />
  ) : state.filter === 'all' ? (
    <EmptyState icon={MessagesSquare} title={t('empty.all')}>
      {t('empty.allText')}
    </EmptyState>
  ) : (
    <EmptyState
      icon={SearchX}
      title={t(`empty.${state.filter as Exclude<(typeof CONVERSATION_FILTERS)[number], 'all'>}`)}
      action={
        <Button variant="outline" onClick={clear}>
          {t('empty.clear')}
        </Button>
      }
    />
  );

  const toolbar = (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
      <FilterGroup label={t('filter.label')} value={state.filter} onValueChange={(filter) => change({ filter })}>
        {CONVERSATION_FILTERS.map((filter) => (
          <FilterGroupItem key={filter} value={filter}>
            {t(`filter.${filter}`)}
          </FilterGroupItem>
        ))}
      </FilterGroup>
      <SearchField value={state.search} onSearch={(search) => change({ search }, { replace: true })} />
    </div>
  );

  return (
    <Page title={t('title')} description={t('description')} toolbar={toolbar}>
      {conversations.isError && !conversations.data ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg bg-destructive-soft px-4 py-3 text-sm text-destructive">
          {t('loadFailed')}
          <Button size="sm" variant="outline" onClick={() => void conversations.refetch()}>
            {t('tryAgain')}
          </Button>
        </div>
      ) : (
        <DataTable
          label={t('title')}
          columns={columns}
          rows={conversations.data?.data}
          getRowId={(row) => row.id}
          rowHref={(row) => href({ conversation: row.id })}
          selectedId={state.conversation}
          fetching={conversations.isPlaceholderData}
          empty={empty}
          meta={conversations.data?.meta}
          onPageChange={(page) => change({ page })}
          card={(row) => (
            <span className="flex flex-col gap-1.5">
              <span className="line-clamp-2 font-medium">{row.firstMessage ?? t('noFirstMessage')}</span>
              <Outcome row={row} />
              <span className="text-xs text-muted-foreground">
                {formatChatTime(row.lastMessageAt, locale)} · {t('messageCount', { count: row.messageCount })}
              </span>
            </span>
          )}
        />
      )}
      <p className="text-xs text-muted-foreground">{t('kept')}</p>
      <ConversationSheet id={state.conversation} onClose={() => change({ conversation: '' })} />
    </Page>
  );
}

/** What came of a conversation: answers it could not give, the contact form, the lead's status */
function Outcome({ row }: { row: ChatConversationListItem }) {
  const t = useTranslations('conversations');
  const labels = useLeadLabels();
  if (row.notAnsweredCount === 0 && !row.handedOff && !row.lead) return null;
  return (
    <span className="flex flex-wrap gap-1">
      {row.notAnsweredCount > 0 && <Badge tone="attention">{t('notAnsweredCount', { count: row.notAnsweredCount })}</Badge>}
      {row.handedOff && <Badge tone="accent">{t('handedOff')}</Badge>}
      {row.lead && <Badge tone="neutral">{t('leadStatus', { status: labels.status(row.lead.status) })}</Badge>}
    </span>
  );
}

/**
 * The search: what is typed goes into the address after a pause, without a history entry per
 * letter. When the address changes otherwise (Clear, back), the field shows the address's search.
 */
function SearchField({ value, onSearch }: { value: string; onSearch: (search: string) => void }) {
  const t = useTranslations('conversations.search');
  const [text, setText] = useState(value);
  // The address's search last seen, and the one this field last sent there
  const [seen, setSeen] = useState(value);
  const [sent, setSent] = useState(value);
  if (value !== seen) {
    setSeen(value);
    if (value !== sent) {
      setText(value);
      setSent(value);
    }
  }
  useEffect(() => {
    if (text.trim() === sent) return;
    const timer = setTimeout(() => {
      setSent(text.trim());
      onSearch(text.trim());
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [onSearch, sent, text]);
  return (
    <div className="relative lg:w-80">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <Input type="search" value={text} onChange={(event) => setText(event.target.value)} placeholder={t('placeholder')} aria-label={t('label')} className="pl-9" />
    </div>
  );
}
