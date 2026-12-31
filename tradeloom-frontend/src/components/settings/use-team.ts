'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { teamApi } from '@/lib/api';
import { tenantKey } from '@/lib/query/keys';
import { useTenantApi } from '@/lib/query/use-tenant-api';
import type { InviteMemberData, TeamRole } from '@/types';

// Settings → Team's reads and changes (ui-rules.md → 10): every change reads the team again

const TEAM = 'team';

export function useTeam() {
  const { tenantId, withToken } = useTenantApi();
  return useQuery({ queryKey: tenantKey(tenantId, TEAM), queryFn: withToken(teamApi.get), enabled: !!tenantId });
}

function useTeamChange<V, R>(change: (token: string, variables: V) => Promise<R>) {
  const { tenantId, withToken } = useTenantApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (variables: V) => withToken((token) => change(token, variables))(),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: tenantKey(tenantId, TEAM) }),
  });
}

export const useInviteMember = () => useTeamChange((token, data: InviteMemberData) => teamApi.invite(token, data));
export const useChangeRole = () => useTeamChange((token, { id, role }: { id: string; role: TeamRole }) => teamApi.changeRole(token, id, role));
export const useRemoveMember = () => useTeamChange((token, id: string) => teamApi.remove(token, id));
export const useResendInvite = () => useTeamChange((token, id: string) => teamApi.resend(token, id));
export const useCancelInvite = () => useTeamChange((token, id: string) => teamApi.cancel(token, id));
