'use client';

import type { ChatLeadListItem } from '@tradeloom/contracts';
import { CalendarCheck, CalendarClock, Inbox, SearchX } from 'lucide-react';
import { useMemo } from 'react';
import { useTranslations } from 'use-intl';
import { locationName } from '@/components/chat/chat-lead';
import { formatChatTime } from '@/components/chat/ConversationMessages';
import { useLeadLabels } from '@/components/chat/use-lead-labels';
import { Page } from '@/components/frame/Page';
import { Button } from '@/components/ui/button';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/empty-state';
import { FilterGroup, FilterGroupItem } from '@/components/ui/filter-group';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useLocaleTag } from '@/i18n/use-locale-tag';
import { useListState } from '@/lib/use-list-state';
import { LeadSheet } from './LeadSheet';
import { LeadStatusBadge } from './LeadStatusBadge';
import { LEAD_FILTERS, LEADS_LIST, leadsFiltered } from './leads-list';
import { useLocations } from '@/components/settings/use-shop-settings';
import { useLeadsPage } from './use-leads';

// The Select's value for every location ('' is not a value Radix allows)
const ALL_LOCATIONS = 'all';

/**
 * Förfrågningar (docs/design/chatbot.md § 9; dashboard-redesign.md step 4c): the contact
 * forms visitors sent from the chat, the new ones first; filters, page and the open lead are
 * in the address, so the lead email's and the weekly summary's links open where they point.
 */
export function LeadsScreen() {
  const t = useTranslations('leads');
  const labels = useLeadLabels();
  const locale = useLocaleTag();
  const { state, change, href } = useListState(LEADS_LIST);
  const leads = useLeadsPage(state);
  const locations = useLocations();
  const shopLocations = useMemo(() => locations.data ?? [], [locations.data]);
  const several = shopLocations.length > 1;

  const columns = useMemo<DataTableColumn<ChatLeadListItem>[]>(
    () => [
      {
        id: 'visitor',
        header: t('columns.visitor'),
        cell: (lead) => (
          <span className="flex flex-col">
            <span className="font-medium text-foreground">{lead.name}</span>
            <span className="text-xs text-muted-foreground">{[lead.email, lead.phone].filter(Boolean).join(', ')}</span>
          </span>
        ),
      },
      {
        id: 'question',
        header: t('columns.question'),
        className: 'max-w-md',
        cell: (lead) => (
          <span className="flex flex-col gap-1">
            <span className="line-clamp-2">{lead.question}</span>
            <LeadTime lead={lead} />
          </span>
        ),
      },
      ...(several
        ? [{ id: 'location', header: t('columns.location'), cell: (lead: ChatLeadListItem) => locationName(shopLocations, lead.locationId) ?? t('noLocation') }]
        : []),
      { id: 'reason', header: t('columns.reason'), className: 'text-muted-foreground', cell: (lead) => labels.reason(lead.reason) },
      { id: 'status', header: t('columns.status'), cell: (lead) => <LeadStatusBadge status={lead.status} /> },
      { id: 'sent', header: t('columns.sent'), className: 'whitespace-nowrap text-muted-foreground', cell: (lead) => formatChatTime(lead.createdAt, locale) },
    ],
    [labels, locale, several, shopLocations, t],
  );

  const filtered = leadsFiltered(state);
  const empty = filtered ? (
    <EmptyState
      icon={SearchX}
      title={t('empty.filteredTitle')}
      action={
        <Button variant="outline" onClick={() => change({ status: LEADS_LIST.status.default, locationId: '' })}>
          {t('empty.clearFilters')}
        </Button>
      }
    />
  ) : (
    <EmptyState
      icon={Inbox}
      title={t('empty.newTitle')}
      action={
        <Button variant="outline" onClick={() => change({ status: 'all' })}>
          {t('empty.seeAll')}
        </Button>
      }
    >
      {t('empty.newText')}
    </EmptyState>
  );

  const toolbar = (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
      <FilterGroup label={t('filter.label')} value={state.status} onValueChange={(status) => change({ status })}>
        {LEAD_FILTERS.map((filter) => (
          <FilterGroupItem key={filter} value={filter}>
            {t(`filter.${filter}`)}
          </FilterGroupItem>
        ))}
      </FilterGroup>
      {several && (
        <Select value={state.locationId || ALL_LOCATIONS} onValueChange={(value) => change({ locationId: value === ALL_LOCATIONS ? '' : value })}>
          <SelectTrigger aria-label={t('filter.location')} className="sm:w-56">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_LOCATIONS}>{t('filter.allLocations')}</SelectItem>
            {shopLocations.map((location) => (
              <SelectItem key={location.id} value={location.id}>
                {location.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </div>
  );

  return (
    <Page title={t('title')} description={t('description')} toolbar={toolbar}>
      {leads.isError && !leads.data ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg bg-destructive-soft px-4 py-3 text-sm text-destructive">
          {t('loadFailed')}
          <Button size="sm" variant="outline" onClick={() => void leads.refetch()}>
            {t('tryAgain')}
          </Button>
        </div>
      ) : (
        <DataTable
          label={t('title')}
          columns={columns}
          rows={leads.data?.data}
          getRowId={(lead) => lead.id}
          rowHref={(lead) => href({ lead: lead.id })}
          selectedId={state.lead}
          fetching={leads.isPlaceholderData}
          empty={empty}
          meta={leads.data?.meta}
          onPageChange={(page) => change({ page })}
          card={(lead) => (
            <span className="flex flex-col gap-1.5">
              <span className="flex items-start justify-between gap-2">
                <span className="font-medium">{lead.name}</span>
                <LeadStatusBadge status={lead.status} />
              </span>
              <span className="line-clamp-2 text-sm text-muted-foreground">{lead.question}</span>
              <LeadTime lead={lead} />
              <span className="text-xs text-muted-foreground">
                {formatChatTime(lead.createdAt, locale)}
                {several && ` · ${locationName(shopLocations, lead.locationId) ?? t('noLocation')}`}
              </span>
            </span>
          )}
        />
      )}
      <p className="text-xs text-muted-foreground">{t('kept')}</p>
      <LeadSheet id={state.lead} locations={shopLocations} onClose={() => change({ lead: '' })} />
    </Page>
  );
}

/** A booking's agreed time, else the time that suits the visitor */
function LeadTime({ lead }: { lead: ChatLeadListItem }) {
  const t = useTranslations('leads');
  if (lead.bookedTime) {
    return (
      <span className="flex items-center gap-1 text-xs font-medium text-booking-foreground">
        <CalendarCheck className="size-3.5 shrink-0" aria-hidden="true" />
        {t('bookedTime', { time: lead.bookedTime })}
      </span>
    );
  }
  if (!lead.preferredTime) return null;
  return (
    <span className="flex items-center gap-1 text-xs text-muted-foreground">
      <CalendarClock className="size-3.5 shrink-0" aria-hidden="true" />
      {t('suits', { time: lead.preferredTime })}
    </span>
  );
}
