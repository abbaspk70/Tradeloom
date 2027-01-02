'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { TenantFeature } from '@tradeloom/contracts';
import type {
  ChatLookData,
  ChatSettings,
  ChatTryMessageData,
  ChatPriceList,
  ChatWebPage,
  ImportChatSimpleServicesData,
  SaveChatQuestionData,
  SaveChatSimpleServiceData,
  SaveChatSettingsData,
} from '@/types';
import { chatApi, serviceTemplateApi, tradeInApi } from '@/lib/api';
import { tenantKey } from '@/lib/query/keys';
import { useTenantApi } from '@/lib/query/use-tenant-api';
import { serviceTypeFaqRows, tradeInFaqRows } from './chat-shared-faq';

// The Chatbot screen's reads and changes (ui-rules.md → 10). Every key starts with 'chat', so a
// change to the settings or the keys also refreshes the home's setup path and month
// ('chat', 'setup' / 'statistics').

const CHAT = 'chat';
// How often the web pages are read again while one waits to be read
const WEB_PAGES_POLL_MS = 3000;

export function useChatSettings() {
  const { tenantId, withToken } = useTenantApi();
  return useQuery({ queryKey: tenantKey(tenantId, CHAT, 'settings'), queryFn: withToken(chatApi.getSettings), enabled: !!tenantId });
}

/** Saves the settings (Settings) or the look (Look, its own route, so neither overwrites the other) */
function useSaveChat<T>(save: (token: string, data: T) => Promise<ChatSettings>) {
  const { tenantId, withToken } = useTenantApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: T) => withToken((token) => save(token, data))(),
    // The saved settings replace the cached ones; everything else of the chat reads again
    onSuccess: (saved: ChatSettings) => {
      queryClient.setQueryData(tenantKey(tenantId, CHAT, 'settings'), saved);
      void queryClient.invalidateQueries({ queryKey: tenantKey(tenantId, CHAT), predicate: (query) => query.queryKey[3] !== 'settings' });
    },
  });
}

export const useSaveChatSettings = () => useSaveChat<SaveChatSettingsData>(chatApi.saveSettings);
export const useSaveChatLook = () => useSaveChat<ChatLookData>(chatApi.saveLook);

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

/** What the bot knows: its facts counted per kind */
export function useChatKnowledge() {
  const { tenantId, withToken } = useTenantApi();
  return useQuery({ queryKey: tenantKey(tenantId, CHAT, 'knowledge'), queryFn: withToken(chatApi.getKnowledge), enabled: !!tenantId });
}

/**
 * A change to what the bot knows (a question, a service, a web page, Rebuild): every read of
 * the chat but its settings reads again, so the counts and the home's setup path follow
 */
function useKnowledgeChange<V, R>(change: (token: string, variables: V) => Promise<R>) {
  const { tenantId, withToken } = useTenantApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (variables: V) => withToken((token) => change(token, variables))(),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: tenantKey(tenantId, CHAT), predicate: (query) => query.queryKey[3] !== 'settings' }),
  });
}

export const useRebuildKnowledge = () => useKnowledgeChange<void, unknown>((token) => chatApi.rebuildKnowledge(token));

export function useChatQuestions() {
  const { tenantId, withToken } = useTenantApi();
  return useQuery({ queryKey: tenantKey(tenantId, CHAT, 'questions'), queryFn: withToken(chatApi.getQuestions), enabled: !!tenantId });
}

/** Adds a question (`id` null) or changes one */
export const useSaveChatQuestion = () =>
  useKnowledgeChange((token, { id, data }: { id: string | null; data: SaveChatQuestionData }) =>
    id ? chatApi.updateQuestion(token, id, data) : chatApi.createQuestion(token, data),
  );
export const useDeleteChatQuestion = () => useKnowledgeChange((token, id: string) => chatApi.deleteQuestion(token, id));

/** A chat-only shop's own services */
export function useSimpleServices() {
  const { tenantId, withToken } = useTenantApi();
  return useQuery({ queryKey: tenantKey(tenantId, CHAT, 'simpleServices'), queryFn: withToken(chatApi.getSimpleServices), enabled: !!tenantId });
}

export const useSaveSimpleService = () =>
  useKnowledgeChange((token, { id, data }: { id: string | null; data: SaveChatSimpleServiceData }) =>
    id ? chatApi.updateSimpleService(token, id, data) : chatApi.createSimpleService(token, data),
  );
export const useDeleteSimpleService = () => useKnowledgeChange((token, id: string) => chatApi.deleteSimpleService(token, id));

/** Import CSV: a dry run changes nothing, so only the real import reads the chat again */
export function useImportSimpleServices() {
  const { tenantId, withToken } = useTenantApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: ImportChatSimpleServicesData) => withToken((token) => chatApi.importSimpleServices(token, data))(),
    onSuccess: (_, data) => {
      if (!data.dryRun) void queryClient.invalidateQueries({ queryKey: tenantKey(tenantId, CHAT), predicate: (query) => query.queryKey[3] !== 'settings' });
    },
  });
}

/**
 * The price list from a link (chatbot.md L6), read again every few seconds while a read
 * waits; when it is done, the services and the counts of what the bot knows read again too
 */
export function useChatPriceList() {
  const { tenantId, withToken } = useTenantApi();
  const queryClient = useQueryClient();
  const queryKey = tenantKey(tenantId, CHAT, 'priceList');
  return useQuery({
    queryKey,
    queryFn: withToken<ChatPriceList | null>(async (token) => {
      const before = queryClient.getQueryData<ChatPriceList | null>(queryKey);
      const list = await chatApi.getPriceList(token);
      if (before?.status === 'waiting' && list?.status !== 'waiting') {
        void queryClient.invalidateQueries({ queryKey: tenantKey(tenantId, CHAT, 'simpleServices') });
        void queryClient.invalidateQueries({ queryKey: tenantKey(tenantId, CHAT, 'knowledge') });
      }
      return list;
    }),
    refetchInterval: (query) => (query.state.data?.status === 'waiting' ? WEB_PAGES_POLL_MS : false),
    enabled: !!tenantId,
  });
}

/** Saves the address (null stops reading) or asks for a read; the answer is the list's new state */
export function useChangePriceList() {
  const { tenantId, withToken } = useTenantApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (change: { action: 'save'; url: string | null } | { action: 'read'; applyRemovals: boolean }) =>
      withToken((token) => (change.action === 'save' ? chatApi.savePriceList(token, change.url) : chatApi.readPriceList(token, change.applyRemovals)))(),
    onSuccess: (list) => queryClient.setQueryData(tenantKey(tenantId, CHAT, 'priceList'), list),
  });
}

const isWaiting = (page: ChatWebPage) => page.status === 'waiting';

/**
 * The shop's web pages, read again every few seconds while one waits to be read; when the
 * last one has been read, the counts of what the bot knows read again too
 */
export function useChatWebPages() {
  const { tenantId, withToken } = useTenantApi();
  const queryClient = useQueryClient();
  const queryKey = tenantKey(tenantId, CHAT, 'webPages');
  return useQuery({
    queryKey,
    queryFn: withToken<ChatWebPage[]>(async (token) => {
      const before = queryClient.getQueryData<ChatWebPage[]>(queryKey);
      const pages = await chatApi.getWebPages(token);
      if (before?.some(isWaiting) && !pages.some(isWaiting)) {
        void queryClient.invalidateQueries({ queryKey: tenantKey(tenantId, CHAT, 'knowledge') });
      }
      return pages;
    }),
    refetchInterval: (query) => (query.state.data?.some(isWaiting) ? WEB_PAGES_POLL_MS : false),
    enabled: !!tenantId,
  });
}

export const useAddWebPages = () => useKnowledgeChange((token, urls: string[]) => chatApi.addWebPages(token, urls));
export const useAddSitemap = () => useKnowledgeChange((token, url: string) => chatApi.addSitemap(token, url));

/** One page: ticked or unticked, read again or removed */
export type WebPageChange = { id: string } & ({ action: 'include'; included: boolean } | { action: 'read' } | { action: 'remove' });
export const useChangeWebPage = () =>
  useKnowledgeChange((token, change: WebPageChange): Promise<unknown> => {
    switch (change.action) {
      case 'include':
        return chatApi.setWebPageIncluded(token, change.id, change.included);
      case 'read':
        return chatApi.readWebPage(token, change.id);
      case 'remove':
        return chatApi.deleteWebPage(token, change.id);
    }
  });

/**
 * The FAQ entries of the service types (catalog) and the trade-in pages (trade_in) the bot
 * answers from, each marked used or left out; null for a part the plan lacks
 */
export function useSharedFaqSources(features: readonly TenantFeature[]) {
  const { tenantId, withToken } = useTenantApi();
  const hasCatalog = features.includes('catalog');
  const hasTradeIn = features.includes('trade_in');
  return useQuery({
    queryKey: tenantKey(tenantId, CHAT, 'sharedFaq', hasCatalog, hasTradeIn),
    queryFn: withToken((token) =>
      Promise.all([
        hasCatalog ? serviceTemplateApi.getAll(token).then(serviceTypeFaqRows) : null,
        hasTradeIn ? tradeInApi.getPageTemplates(token).then((templates) => tradeInFaqRows(templates.faq)) : null,
      ]).then(([serviceTypes, tradeIn]) => ({ serviceTypes, tradeIn })),
    ),
    enabled: !!tenantId && (hasCatalog || hasTradeIn),
  });
}
