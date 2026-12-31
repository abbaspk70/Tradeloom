'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ChatSettings, ChatTryMessageData, SaveChatSettingsData } from '@/types';
import { chatApi } from '@/lib/api';
import { tenantKey } from '@/lib/query/keys';
import { useTenantApi } from '@/lib/query/use-tenant-api';

// The Chatbot screen's reads and changes (ui-rules.md → 10). Every key starts with 'chat', so a
// change to the settings or the keys also refreshes the home's setup path and month
// ('chat', 'setup' / 'statistics').

const CHAT = 'chat';

export function useChatSettings() {
  const { tenantId, withToken } = useTenantApi();
  return useQuery({ queryKey: tenantKey(tenantId, CHAT, 'settings'), queryFn: withToken(chatApi.getSettings), enabled: !!tenantId });
}

/** Saves the settings; the saved ones replace the cached ones, everything else of the chat reads again */
export function useSaveChatSettings() {
  const { tenantId, withToken } = useTenantApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (settings: SaveChatSettingsData) => withToken((token) => chatApi.saveSettings(token, settings))(),
    onSuccess: (saved: ChatSettings) => {
      queryClient.setQueryData(tenantKey(tenantId, CHAT, 'settings'), saved);
      void queryClient.invalidateQueries({ queryKey: tenantKey(tenantId, CHAT), predicate: (query) => query.queryKey[3] !== 'settings' });
    },
  });
}

export function useChatUsage() {
  const { tenantId, withToken } = useTenantApi();
  return useQuery({ queryKey: tenantKey(tenantId, CHAT, 'usage'), queryFn: withToken(chatApi.getUsage), enabled: !!tenantId });
}

export function useChatStatistics() {
  const { tenantId, withToken } = useTenantApi();
  return useQuery({ queryKey: tenantKey(tenantId, CHAT, 'statistics'), queryFn: withToken(chatApi.getStatistics), enabled: !!tenantId });
}

export function useChatKeys() {
  const { tenantId, withToken } = useTenantApi();
  return useQuery({ queryKey: tenantKey(tenantId, CHAT, 'keys'), queryFn: withToken(chatApi.getKeys), enabled: !!tenantId });
}

/** Makes a key or revokes one (`id`); the list and the setup path read again */
export function useChangeChatKey() {
  const { tenantId, withToken } = useTenantApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (revokeId: string | null) => withToken((token) => (revokeId ? chatApi.revokeKey(token, revokeId) : chatApi.createKey(token)))(),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: tenantKey(tenantId, CHAT) }),
  });
}

/** One message on Try it: answered as on the website, and counted in the month */
export function useTryMessage() {
  const { tenantId, withToken } = useTenantApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (message: ChatTryMessageData) => withToken((token) => chatApi.tryMessage(token, message))(),
    onSettled: () => {
      for (const part of ['usage', 'statistics']) void queryClient.invalidateQueries({ queryKey: tenantKey(tenantId, CHAT, part) });
    },
  });
}
