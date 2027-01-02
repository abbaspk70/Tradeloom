'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { demosApi } from '@/lib/api';
import { tenantKey } from '@/lib/query/keys';
import { useTenantApi } from '@/lib/query/use-tenant-api';
import type { ChatTryMessageData, ChatWebPage, CreateDemoData, DemoSuggestionsData, HandOverDemoData, ImportChatSimpleServicesData } from '@/types';

// The owner area's Demos (docs/design/go-to-market.md → M3). The keys start with the operator's
// own shop, as every query's; 'demos' and the demo's id after it
const DEMOS = 'demos';
// How often a demo's pages are read again while one waits to be read
const PAGES_POLL_MS = 3000;

export function useDemos() {
  const { tenantId, withToken } = useTenantApi();
  return useQuery({ queryKey: tenantKey(tenantId, DEMOS), queryFn: withToken(demosApi.list), enabled: !!tenantId });
}

export function useCreateDemo() {
  const { tenantId, withToken } = useTenantApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: CreateDemoData) => withToken((token) => demosApi.create(token, data))(),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: tenantKey(tenantId, DEMOS) }),
  });
}

export function useDemoPages(demoId: string) {
  const { tenantId, withToken } = useTenantApi();
  return useQuery({
    queryKey: tenantKey(tenantId, DEMOS, demoId, 'pages'),
    queryFn: withToken<ChatWebPage[]>((token) => demosApi.pages(token, demoId)),
    enabled: !!tenantId && !!demoId,
    refetchInterval: (query) => (query.state.data?.some((page) => page.status === 'waiting') ? PAGES_POLL_MS : false),
  });
}

/** The demo's own services and prices (option C) */
export function useDemoServices(demoId: string) {
  const { tenantId, withToken } = useTenantApi();
  return useQuery({
    queryKey: tenantKey(tenantId, DEMOS, demoId, 'services'),
    queryFn: withToken((token) => demosApi.services(token, demoId)),
    enabled: !!tenantId && !!demoId,
  });
}

/** Import CSV into the demo: a dry run changes nothing, so only the real import reads the list again */
export function useImportDemoServices(demoId: string) {
  const { tenantId, withToken } = useTenantApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: ImportChatSimpleServicesData) => withToken((token) => demosApi.importServices(token, demoId, data))(),
    onSuccess: (_, data) => {
      if (!data.dryRun) void queryClient.invalidateQueries({ queryKey: tenantKey(tenantId, DEMOS, demoId, 'services') });
    },
  });
}

export function useReadDemoSite(demoId: string) {
  const { tenantId, withToken } = useTenantApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => withToken((token) => demosApi.readSite(token, demoId))(),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: tenantKey(tenantId, DEMOS, demoId, 'pages') }),
  });
}

/** Try it on the demo's bot: ChatTryTab's `ask` */
export function useDemoTry(demoId: string) {
  const { withToken } = useTenantApi();
  return useMutation({ mutationFn: (message: ChatTryMessageData) => withToken((token) => demosApi.tryMessage(token, demoId, message))() });
}

export function useHandOverDemo(demoId: string) {
  const { tenantId, withToken } = useTenantApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: HandOverDemoData) => withToken((token) => demosApi.handOver(token, demoId, data))(),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: tenantKey(tenantId, DEMOS) }),
  });
}

export function useExtendDemo(demoId: string) {
  const { tenantId, withToken } = useTenantApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => withToken((token) => demosApi.extend(token, demoId))(),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: tenantKey(tenantId, DEMOS) }),
  });
}

export function useDeleteDemo() {
  const { tenantId, withToken } = useTenantApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (demoId: string) => withToken((token) => demosApi.delete(token, demoId))(),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: tenantKey(tenantId, DEMOS) }),
  });
}

/** The demo's link (go-to-market.md → M3b): its state, the requests and what was asked */
export function useDemoLink(demoId: string) {
  const { tenantId, withToken } = useTenantApi();
  return useQuery({
    queryKey: tenantKey(tenantId, DEMOS, demoId, 'link'),
    queryFn: withToken((token) => demosApi.link(token, demoId)),
    enabled: !!tenantId && !!demoId,
  });
}

function useLinkChange<T = void, R = unknown>(demoId: string, change: (token: string, value: T) => Promise<R>) {
  const { tenantId, withToken } = useTenantApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (value: T) => withToken((token) => change(token, value))(),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: tenantKey(tenantId, DEMOS, demoId, 'link') }),
  });
}

export const useMakeDemoLink = (demoId: string) => useLinkChange(demoId, (token) => demosApi.makeLink(token, demoId));
export const useDemoLinkOff = (demoId: string) => useLinkChange(demoId, (token) => demosApi.linkOff(token, demoId));
export const useSaveDemoSuggestions = (demoId: string) =>
  useLinkChange(demoId, (token, data: DemoSuggestionsData) => demosApi.saveSuggestions(token, demoId, data));
