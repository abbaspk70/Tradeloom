import { ChatLeadQuerySchema, ChatLeadStatusValues, type ChatLeadQuery, type ChatLeadStatus } from '@tradeloom/contracts';
import type { ListState } from '@/lib/list-state';

// The Leads screen's address (dashboard-redesign.md → Foundations 2):
// /chat/leads?status=all&locationId=…&page=2&lead=… — the weekly summary and the lead
// email link here. Pure, tested.

/** The status filters in order; `all` shows every status */
export const LEAD_FILTERS = ['new', 'contacted', 'booked', 'closed', 'all'] as const;
export type LeadFilter = (typeof LEAD_FILTERS)[number];

export const LEADS_LIST = {
  status: { default: 'new', values: LEAD_FILTERS },
  locationId: { default: '' },
  lead: { default: '', opens: true },
};
export type LeadsListState = ListState<typeof LEADS_LIST>;

export const LEADS_PAGE_SIZE = 25;

/** The list's request: the filter's status (none for all), the location only when it is one */
export function toLeadsQuery(state: LeadsListState): ChatLeadQuery {
  const status = state.status === 'all' ? undefined : (state.status as ChatLeadStatus);
  const location = ChatLeadQuerySchema.shape.locationId.safeParse(state.locationId || undefined);
  return {
    page: state.page,
    limit: LEADS_PAGE_SIZE,
    ...(status && { status }),
    ...(location.success && location.data && { locationId: location.data }),
  };
}

/** Whether the list is narrowed beyond its default (an empty one then offers to clear the filters) */
export const leadsFiltered = (state: LeadsListState) => state.status !== LEADS_LIST.status.default || state.locationId !== '';

// The filters are the API's statuses and all; a new status needs its filter here
export const LEAD_STATUSES: readonly ChatLeadStatus[] = ChatLeadStatusValues;
