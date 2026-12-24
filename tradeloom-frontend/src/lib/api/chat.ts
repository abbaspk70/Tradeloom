import * as Contracts from '@tradeloom/contracts';
import { fetchParsed } from './client';
import type { ChatTryMessageData, SaveChatSettingsData } from '@/types';

// The shop's chatbot (chat-service, docs/design/chatbot.md): admins, feature `chat`
export const chatApi = {
  getSettings: (token: string) => fetchParsed(Contracts.ChatSettingsResponseSchema, '/chat/settings', { token }),

  saveSettings: (token: string, data: SaveChatSettingsData) =>
    fetchParsed(Contracts.ChatSettingsResponseSchema, '/chat/settings', {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  getKeys: (token: string) => fetchParsed(Contracts.ChatKeyListResponseSchema, '/chat/keys', { token }),

  createKey: (token: string) => fetchParsed(Contracts.ChatKeyResponseSchema, '/chat/keys', { method: 'POST', token }),

  revokeKey: (token: string, id: string) =>
    fetchParsed(Contracts.ChatKeyResponseSchema, `/chat/keys/${id}/revoke`, { method: 'POST', token }),

  getKnowledge: (token: string) =>
    fetchParsed(Contracts.ChatKnowledgeSummaryResponseSchema, '/chat/knowledge', { token }),

  rebuildKnowledge: (token: string) =>
    fetchParsed(Contracts.ChatKnowledgeRebuildResponseSchema, '/chat/knowledge/rebuild', { method: 'POST', token }),

  getUsage: (token: string) => fetchParsed(Contracts.ChatUsageResponseSchema, '/chat/usage', { token }),

  /** Try it: one message, answered like on the website (counted in the month's usage) */
  tryMessage: (token: string, data: ChatTryMessageData) =>
    fetchParsed(Contracts.ChatReplyResponseSchema, '/chat/try', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),
};
