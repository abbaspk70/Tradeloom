'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LEADS_CHANGED_EVENT } from '@/components/chat/chat-lead';
import { chatApi } from '@/lib/api';
import { tenantKey } from '@/lib/query/keys';
import { useTenantApi } from '@/lib/query/use-tenant-api';
import { toConversationsQuery, type ConversationsListState } from './conversations-list';

// The Conversations and Unanswered questions screens' reads and the one change: deleting a
// conversation (a visitor's privacy request) also deletes its lead and its unanswered
// questions, so it invalidates those too and tells the frame's count.

export function useConversationsPage(state: ConversationsListState) {
  const { tenantId, withToken } = useTenantApi();
  const query = toConversationsQuery(state);
  return useQuery({
    queryKey: tenantKey(tenantId, 'conversations', 'list', query),
    queryFn: withToken((token) => chatApi.getConversations(token, query)),
    enabled: !!tenantId,
    placeholderData: keepPreviousData,
  });
}

export function useConversation(id: string) {
  const { tenantId, withToken } = useTenantApi();
  return useQuery({
    queryKey: tenantKey(tenantId, 'conversations', 'one', id),
    queryFn: withToken((token) => chatApi.getConversation(token, id)),
    enabled: !!tenantId && !!id,
  });
}

export function useDeleteConversation() {
  const { tenantId, withToken } = useTenantApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => withToken((token) => chatApi.deleteConversation(token, id))(),
    onSuccess: (_result, id) => {
      queryClient.removeQueries({ queryKey: tenantKey(tenantId, 'conversations', 'one', id) });
      for (const part of ['conversations', 'unanswered', 'leads']) void queryClient.invalidateQueries({ queryKey: tenantKey(tenantId, part) });
      window.dispatchEvent(new Event(LEADS_CHANGED_EVENT));
    },
  });
}
