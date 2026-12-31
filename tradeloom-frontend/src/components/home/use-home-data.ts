'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'use-intl';
import { LEADS_CHANGED_EVENT } from '@/components/chat/chat-lead';
import { chatSetupSteps } from '@/components/chat/chat-setup';
import { toast } from '@/components/ui/toast';
import { useAuth } from '@/contexts/AuthContext';
import { billingApi, businessProfileApi, chatApi, locationApi } from '@/lib/api';
import { can, type Viewer } from '@/lib/permissions';
import { tenantKey } from '@/lib/query/keys';

// The home's reads (foundation 1): each through TanStack Query, keyed in the shop's own space,
// read only when the person may (the gateway refuses the rest anyway). A changed lead
// invalidates every 'leads' query and tells the frame's count (LEADS_CHANGED_EVENT).

/** How many waiting customers the home lists; the rest are on the Leads screen */
export const HOME_LEADS = 5;
/** How many of the questions the bot could not answer the home shows */
export const HOME_UNANSWERED = 3;

function useTenant() {
  const { user, getToken } = useAuth();
  const tenantId = user?.tenantId ?? '';
  /** The call with the token, or an error when signed out meanwhile (the query shows its error state) */
  const withToken = <T,>(call: (token: string) => Promise<T>) => () => {
    const token = getToken();
    if (!token) return Promise.reject(new Error('Not signed in'));
    return call(token);
  };
  return { tenantId, withToken };
}

export function useWaitingLeads(viewer: Viewer | null) {
  const { tenantId, withToken } = useTenant();
  return useQuery({
    queryKey: tenantKey(tenantId, 'leads', 'home'),
    queryFn: withToken((token) => chatApi.getLeads(token, { status: 'new', limit: HOME_LEADS })),
    enabled: !!viewer && !!tenantId && can(viewer, 'leads.view'),
    refetchInterval: 60_000,
  });
}

export function useUnansweredQuestions(viewer: Viewer | null) {
  const { tenantId, withToken } = useTenant();
  return useQuery({
    queryKey: tenantKey(tenantId, 'unanswered'),
    queryFn: withToken((token) => chatApi.getUnanswered(token)),
    enabled: !!viewer && !!tenantId && can(viewer, 'unanswered.view'),
  });
}

export function useChatStatistics(viewer: Viewer | null) {
  const { tenantId, withToken } = useTenant();
  return useQuery({
    queryKey: tenantKey(tenantId, 'chat', 'statistics'),
    queryFn: withToken((token) => chatApi.getStatistics(token)),
    enabled: !!viewer && !!tenantId && can(viewer, 'chat.manage'),
  });
}

/** The chat's checklist (the same steps as before, chat-setup.ts), for admins */
export function useChatSetupSteps(viewer: Viewer | null) {
  const { tenantId, withToken } = useTenant();
  return useQuery({
    queryKey: tenantKey(tenantId, 'chat', 'setup'),
    queryFn: withToken(async (token) => {
      const [profile, locations, knowledge, settings, conversations, statistics] = await Promise.all([
        businessProfileApi.get(token),
        locationApi.getAll(token),
        chatApi.getKnowledge(token),
        chatApi.getSettings(token),
        chatApi.getConversations(token, { limit: 1 }),
        chatApi.getStatistics(token),
      ]);
      return chatSetupSteps({
        profile,
        locations,
        knowledge,
        settings,
        hasConversation: conversations.meta.total > 0,
        hasAnswered: statistics.months.some((month) => month.answered > 0),
      });
    }),
    enabled: !!viewer && !!tenantId && can(viewer, 'chat.manage'),
  });
}

/** Whether the shop's plan has ended (contact forms only), for admins; Staff are not told here */
export function usePlanEnded(viewer: Viewer | null) {
  const { tenantId, withToken } = useTenant();
  const billing = useQuery({
    queryKey: tenantKey(tenantId, 'billing'),
    queryFn: withToken((token) => billingApi.get(token)),
    enabled: !!viewer && !!tenantId && can(viewer, 'billing.manage'),
  });
  return { ended: billing.data?.state === 'ended', isLoading: billing.isLoading };
}

/** Marks a waiting customer contacted: the home's list, the Leads screen and the frame's count update together */
export function useMarkContacted() {
  const { tenantId, withToken } = useTenant();
  const queryClient = useQueryClient();
  const t = useTranslations('home');
  return useMutation({
    mutationFn: (leadId: string) => withToken((token) => chatApi.updateLead(token, leadId, { status: 'contacted' }))(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: tenantKey(tenantId, 'leads') });
      void queryClient.invalidateQueries({ queryKey: tenantKey(tenantId, 'chat', 'statistics') });
      window.dispatchEvent(new Event(LEADS_CHANGED_EVENT));
      toast.success(t('markedContacted'));
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : t('markFailed')),
  });
}
