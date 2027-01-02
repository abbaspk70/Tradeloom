import * as Contracts from '@tradeloom/contracts';
import { fetchParsed, toQueryString } from './client';
import type {
  ChatConversationFilter,
  ChatLeadStatus,
  ChatTryMessageData,
  SaveChatQuestionData,
  SaveChatSimpleServiceData,
  ImportChatSimpleServicesData,
  SaveChatSettingsData,
  UpdateChatLeadData,
  ConfirmChatBookingData,
  ChatLookData,
} from '@/types';

// The shop's chatbot (chat-service, docs/design/chatbot.md): feature `chat`; admins, except leads
export const chatApi = {
  getSettings: (token: string) => fetchParsed(Contracts.ChatSettingsResponseSchema, '/chat/settings', { token }),

  saveSettings: (token: string, data: SaveChatSettingsData) =>
    fetchParsed(Contracts.ChatSettingsResponseSchema, '/chat/settings', {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  // The widget's look (Chat → Look): its own save, the Settings tab's fields stay
  saveLook: (token: string, data: ChatLookData) =>
    fetchParsed(Contracts.ChatSettingsResponseSchema, '/chat/settings/look', {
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

  getQuestions: (token: string) => fetchParsed(Contracts.ChatQuestionListResponseSchema, '/chat/questions', { token }),

  createQuestion: (token: string, data: SaveChatQuestionData) =>
    fetchParsed(Contracts.ChatQuestionResponseSchema, '/chat/questions', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  updateQuestion: (token: string, id: string, data: SaveChatQuestionData) =>
    fetchParsed(Contracts.ChatQuestionResponseSchema, `/chat/questions/${id}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  deleteQuestion: (token: string, id: string) =>
    fetchParsed(Contracts.SuccessResponseSchema, `/chat/questions/${id}`, { method: 'DELETE', token }),

  // A chat-only shop's own services with prices
  getSimpleServices: (token: string) =>
    fetchParsed(Contracts.ChatSimpleServiceListResponseSchema, '/chat/services', { token }),

  createSimpleService: (token: string, data: SaveChatSimpleServiceData) =>
    fetchParsed(Contracts.ChatSimpleServiceResponseSchema, '/chat/services', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  updateSimpleService: (token: string, id: string, data: SaveChatSimpleServiceData) =>
    fetchParsed(Contracts.ChatSimpleServiceResponseSchema, `/chat/services/${id}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  // A CSV file's services: dryRun answers what would change and writes nothing
  importSimpleServices: (token: string, data: ImportChatSimpleServicesData) =>
    fetchParsed(Contracts.ChatSimpleServiceImportResultSchema, '/chat/services/import', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  // The price list from a link (chatbot.md L6): null while none is saved; a read is queued
  getPriceList: (token: string) => fetchParsed(Contracts.ChatPriceListGetResponseSchema, '/chat/price-list', { token }),

  savePriceList: (token: string, url: string | null) =>
    fetchParsed(Contracts.ChatPriceListGetResponseSchema, '/chat/price-list', {
      method: 'PUT',
      token,
      body: JSON.stringify({ url }),
    }),

  readPriceList: (token: string, applyRemovals: boolean) =>
    fetchParsed(Contracts.ChatPriceListResponseSchema, '/chat/price-list/read', {
      method: 'POST',
      token,
      body: JSON.stringify({ applyRemovals }),
    }),

  deleteSimpleService: (token: string, id: string) =>
    fetchParsed(Contracts.SuccessResponseSchema, `/chat/services/${id}`, { method: 'DELETE', token }),

  // Pages of the shop's own website the bot reads
  getWebPages: (token: string) => fetchParsed(Contracts.ChatWebPageListResponseSchema, '/chat/pages', { token }),

  addWebPages: (token: string, urls: string[]) =>
    fetchParsed(Contracts.ChatWebPagesAddedResponseSchema, '/chat/pages', {
      method: 'POST',
      token,
      body: JSON.stringify({ urls }),
    }),

  /** Reads the sitemap while waiting (a few seconds) and adds its pages */
  addSitemap: (token: string, url: string) =>
    fetchParsed(Contracts.ChatWebPagesAddedResponseSchema, '/chat/pages/sitemap', {
      method: 'POST',
      token,
      body: JSON.stringify({ url }),
    }),

  setWebPageIncluded: (token: string, id: string, included: boolean) =>
    fetchParsed(Contracts.ChatWebPageResponseSchema, `/chat/pages/${id}`, {
      method: 'PUT',
      token,
      body: JSON.stringify({ included }),
    }),

  readWebPage: (token: string, id: string) =>
    fetchParsed(Contracts.ChatKnowledgeRebuildResponseSchema, `/chat/pages/${id}/read`, { method: 'POST', token }),

  deleteWebPage: (token: string, id: string) =>
    fetchParsed(Contracts.SuccessResponseSchema, `/chat/pages/${id}`, { method: 'DELETE', token }),

  getUsage: (token: string) => fetchParsed(Contracts.ChatUsageResponseSchema, '/chat/usage', { token }),

  /** Try it: one message, answered like on the website (counted in the month's usage) */
  tryMessage: (token: string, data: ChatTryMessageData) =>
    fetchParsed(Contracts.ChatReplyResponseSchema, '/chat/try', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  // Leads: the contact forms visitors sent (Staff and Admins)
  getLeads: (token: string, query: { page?: number; limit?: number; status?: ChatLeadStatus; locationId?: string } = {}) =>
    fetchParsed(Contracts.ChatLeadPageSchema, `/chat/leads${toQueryString(query)}`, { token }),

  getLead: (token: string, id: string) => fetchParsed(Contracts.ChatLeadResponseSchema, `/chat/leads/${id}`, { token }),

  updateLead: (token: string, id: string, data: UpdateChatLeadData) =>
    fetchParsed(Contracts.ChatLeadResponseSchema, `/chat/leads/${id}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  // Confirm booking: the agreed time on the lead, optionally emailed to the visitor
  bookLead: (token: string, id: string, data: ConfirmChatBookingData) =>
    fetchParsed(Contracts.ChatLeadResponseSchema, `/chat/leads/${id}/booking`, {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  // The website's conversations and the questions the bot could not answer (admins)
  getConversations: (
    token: string,
    query: { page?: number; limit?: number; filter?: ChatConversationFilter; search?: string } = {},
  ) =>
    fetchParsed(Contracts.ChatConversationPageSchema, `/chat/conversations${toQueryString(query)}`, { token }),

  getConversation: (token: string, id: string) =>
    fetchParsed(Contracts.ChatConversationResponseSchema, `/chat/conversations/${id}`, { token }),

  // A visitor's privacy request: the conversation, its messages and its contact form
  deleteConversation: (token: string, id: string) =>
    fetchParsed(Contracts.SuccessResponseSchema, `/chat/conversations/${id}`, { method: 'DELETE', token }),

  getUnanswered: (token: string) => fetchParsed(Contracts.ChatUnansweredResponseSchema, '/chat/unanswered', { token }),

  // The Usage tab: twelve months, this one first
  getStatistics: (token: string) => fetchParsed(Contracts.ChatStatisticsResponseSchema, '/chat/statistics', { token }),
};
