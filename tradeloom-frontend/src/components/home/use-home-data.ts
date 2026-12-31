'use client';

import { useQuery } from '@tanstack/react-query';
import { chatSetupSteps } from '@/components/chat/chat-setup';
import { billingApi, businessProfileApi, chatApi, locationApi } from '@/lib/api';
import { can, type Viewer } from '@/lib/permissions';
import { tenantKey } from '@/lib/query/keys';
import { useTenantApi } from '@/lib/query/use-tenant-api';

// The home's reads (foundation 1): each through TanStack Query, keyed in the shop's own space,
// read only when the person may (the gateway refuses the rest anyway). A lead's status
// is changed through the Leads screen's hooks (components/leads/use-leads.ts).

/** How many waiting customers the home lists; the rest are on the Leads screen */
export const HOME_LEADS = 5;
/** How many of the questions the bot could not answer the home shows */
export const HOME_UNANSWERED = 3;

export function useWaitingLeads(viewer: Viewer | null) {
  const { tenantId, withToken } = useTenantApi();
  return useQuery({
    queryKey: tenantKey(tenantId, 'leads', 'home'),
    queryFn: withToken((token) => chatApi.getLeads(token, { status: 'new', limit: HOME_LEADS })),
    enabled: !!viewer && !!tenantId && can(viewer, 'leads.view'),
    refetchInterval: 60_000,
  });
}

export function useUnansweredQuestions(viewer: Viewer | null) {
  const { tenantId, withToken } = useTenantApi();
  return useQuery({
    queryKey: tenantKey(tenantId, 'unanswered'),
    queryFn: withToken((token) => chatApi.getUnanswered(token)),
    enabled: !!viewer && !!tenantId && can(viewer, 'unanswered.view'),
  });
}

export function useChatStatistics(viewer: Viewer | null) {
  const { tenantId, withToken } = useTenantApi();
  return useQuery({
    queryKey: tenantKey(tenantId, 'chat', 'statistics'),
    queryFn: withToken((token) => chatApi.getStatistics(token)),
    enabled: !!viewer && !!tenantId && can(viewer, 'chat.manage'),
  });
}

/** The chat's checklist (the same steps as before, chat-setup.ts), for admins */
export function useChatSetupSteps(viewer: Viewer | null) {
  const { tenantId, withToken } = useTenantApi();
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
  const { tenantId, withToken } = useTenantApi();
  const billing = useQuery({
    queryKey: tenantKey(tenantId, 'billing'),
    queryFn: withToken((token) => billingApi.get(token)),
    enabled: !!viewer && !!tenantId && can(viewer, 'billing.manage'),
  });
  return { ended: billing.data?.state === 'ended', isLoading: billing.isLoading };
}
