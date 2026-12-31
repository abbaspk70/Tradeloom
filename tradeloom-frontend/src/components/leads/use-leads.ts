'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ChatLeadResponse, ConfirmChatBookingDto } from '@tradeloom/contracts';
import { useTranslations } from 'use-intl';
import { LEADS_CHANGED_EVENT } from '@/components/chat/chat-lead';
import { toast } from '@/components/ui/toast';
import { chatApi, locationApi } from '@/lib/api';
import { tenantKey } from '@/lib/query/keys';
import { useTenantApi } from '@/lib/query/use-tenant-api';
import { toLeadsQuery, type LeadsListState } from './leads-list';

// The Leads screen's reads and changes (foundation 1). Every change to a lead invalidates
// every 'leads' query (this list, the home's, the open one) and the chat's statistics, and
// tells the frame's count (LEADS_CHANGED_EVENT).

export function useLeadsPage(state: LeadsListState) {
  const { tenantId, withToken } = useTenantApi();
  const query = toLeadsQuery(state);
  return useQuery({
    queryKey: tenantKey(tenantId, 'leads', 'list', query),
    queryFn: withToken((token) => chatApi.getLeads(token, query)),
    enabled: !!tenantId,
    // A new page or filter keeps the old rows in view while it loads (ui-rules.md → 9)
    placeholderData: keepPreviousData,
  });
}

export function useLead(id: string) {
  const { tenantId, withToken } = useTenantApi();
  return useQuery({
    queryKey: tenantKey(tenantId, 'leads', 'one', id),
    queryFn: withToken((token) => chatApi.getLead(token, id)),
    enabled: !!tenantId && !!id,
  });
}

/** The shop's locations: a shop with several filters by one and sees each lead's */
export function useLocations() {
  const { tenantId, withToken } = useTenantApi();
  return useQuery({
    queryKey: tenantKey(tenantId, 'locations'),
    queryFn: withToken((token) => locationApi.getAll(token)),
    enabled: !!tenantId,
    staleTime: 5 * 60_000,
  });
}

function useLeadChanged() {
  const { tenantId } = useTenantApi();
  const queryClient = useQueryClient();
  return (lead: ChatLeadResponse) => {
    queryClient.setQueryData(tenantKey(tenantId, 'leads', 'one', lead.id), lead);
    void queryClient.invalidateQueries({ queryKey: tenantKey(tenantId, 'leads') });
    void queryClient.invalidateQueries({ queryKey: tenantKey(tenantId, 'chat', 'statistics') });
    window.dispatchEvent(new Event(LEADS_CHANGED_EVENT));
  };
}

type SettableStatus = 'new' | 'contacted' | 'closed';

/** Marks a lead new, contacted or closed (booked only through a booking); the toast repeats the action */
export function useSetLeadStatus() {
  const { withToken } = useTenantApi();
  const changed = useLeadChanged();
  const t = useTranslations('leads');
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: SettableStatus }) => withToken((token) => chatApi.updateLead(token, id, { status }))(),
    onSuccess: (lead) => {
      changed(lead);
      toast.success(t(`statusChanged.${lead.status as SettableStatus}`));
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : t('statusFailed')),
  });
}

/** Confirms (or changes) a booking; the form shows an error itself */
export function useBookLead(id: string) {
  const { withToken } = useTenantApi();
  const changed = useLeadChanged();
  return useMutation({
    mutationFn: (booking: ConfirmChatBookingDto) => withToken((token) => chatApi.bookLead(token, id, booking))(),
    onSuccess: changed,
  });
}
