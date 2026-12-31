'use client';

import type { OfferedPlan } from '@tradeloom/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { usePathname } from 'next/navigation';
import { useEffect, useMemo } from 'react';
import { LEADS_CHANGED_EVENT } from '@/components/chat/chat-lead';
import { useAuth } from '@/contexts/AuthContext';
import { chatApi, chatDraftApi, contentDraftApi, entityDraftApi, plansApi, serviceDraftApi, tradeInDraftApi } from '@/lib/api';
import { buildMenu, type MenuBadge, type MenuGroup } from '@/lib/menu';
import { can, isAdmin, type Viewer } from '@/lib/permissions';
import { tenantKey } from '@/lib/query/keys';

/** Polling for the frame's counts (foundation 1): new leads and drafts show up within a minute */
const COUNT_POLL_MS = 60_000;
const NO_PLANS: OfferedPlan[] = [];

export function useViewer(): Viewer | null {
  const { user } = useAuth();
  return useMemo(() => (user ? { role: user.role, features: user.features } : null), [user]);
}

/** The plans signup offers (public), which name a locked part ("Ingår i Chat Pro"); read for admins only */
export function useOfferedPlans(viewer: Viewer | null): OfferedPlan[] {
  const plans = useQuery({
    queryKey: ['plans', 'offered'],
    queryFn: plansApi.getOffered,
    enabled: !!viewer && isAdmin(viewer),
    staleTime: 60 * 60_000,
  });
  return plans.data ?? NO_PLANS;
}

/** The menu this person sees */
export function useMenu(viewer: Viewer | null, offered: readonly OfferedPlan[]): MenuGroup[] {
  return useMemo(() => (viewer ? buildMenu(viewer, offered) : []), [viewer, offered]);
}

/** The counts beside menu items: new leads and change sets waiting, read again every minute, on focus and on navigation */
export function useFrameCounts(viewer: Viewer | null): Record<MenuBadge, number> {
  const { getToken, user } = useAuth();
  const queryClient = useQueryClient();
  const pathname = usePathname();
  const tenantId = user?.tenantId ?? '';
  const leadsKey = useMemo(() => tenantKey(tenantId, 'frame', 'newLeads'), [tenantId]);
  const draftsKey = useMemo(() => tenantKey(tenantId, 'frame', 'pendingDrafts'), [tenantId]);

  const leadsAllowed = !!viewer && can(viewer, 'leads.view');
  const newLeads = useQuery({
    queryKey: leadsKey,
    enabled: leadsAllowed && !!tenantId,
    refetchInterval: COUNT_POLL_MS,
    queryFn: async () => {
      const token = getToken();
      if (!token) return 0;
      return (await chatApi.getLeads(token, { status: 'new', limit: 1 })).meta.total;
    },
  });

  const features = viewer?.features ?? [];
  const hasCatalog = features.includes('catalog');
  const hasTradeIn = features.includes('trade_in');
  const chatDrafts = !!viewer && features.includes('chat') && isAdmin(viewer);
  const draftsAllowed = !!viewer && can(viewer, 'drafts.view');
  const pendingDrafts = useQuery({
    queryKey: [...draftsKey, hasCatalog, hasTradeIn, chatDrafts],
    enabled: draftsAllowed && !!tenantId,
    refetchInterval: COUNT_POLL_MS,
    queryFn: async () => {
      const token = getToken();
      if (!token) return 0;
      const waiting = { status: 'pending' as const, limit: 1 };
      const pages = await Promise.all([
        ...(hasCatalog ? [contentDraftApi.getPage(token, waiting), serviceDraftApi.getPage(token, waiting), entityDraftApi.getPage(token, waiting)] : []),
        ...(hasTradeIn ? [tradeInDraftApi.getPage(token, waiting)] : []),
        ...(chatDrafts ? [chatDraftApi.getPage(token, waiting)] : []),
      ]);
      return pages.reduce((sum, page) => sum + page.meta.total, 0);
    },
  });

  // A lead's status changed on the Leads screen: the badge at once
  useEffect(() => {
    const onChange = () => void queryClient.invalidateQueries({ queryKey: leadsKey });
    window.addEventListener(LEADS_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(LEADS_CHANGED_EVENT, onChange);
  }, [queryClient, leadsKey]);

  // An approved draft or answered lead elsewhere: read again on every navigation, as before
  useEffect(() => {
    void queryClient.invalidateQueries({ queryKey: tenantKey(tenantId, 'frame') });
  }, [queryClient, tenantId, pathname]);

  // The counts are hints: without them the screens still list everything
  return { newLeads: newLeads.data ?? 0, pendingDrafts: pendingDrafts.data ?? 0 };
}
