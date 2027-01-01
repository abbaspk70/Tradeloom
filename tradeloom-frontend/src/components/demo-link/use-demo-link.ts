'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { demoLinkApi, plansApi } from '@/lib/api';
import type { DemoInterestData, DemoLinkPage } from '@/types';
import { secretFromHash } from './demo-link';

// A demo's page (docs/design/go-to-market.md → M3b): public, the link's secret names the demo

const subscribe = (changed: () => void) => {
  window.addEventListener('hashchange', changed);
  return () => window.removeEventListener('hashchange', changed);
};

/** The secret from the address's fragment: undefined before the browser has it, null without one */
export function useDemoSecret(): string | null | undefined {
  return useSyncExternalStore(
    subscribe,
    () => secretFromHash(window.location.hash),
    () => undefined,
  );
}

const pageKey = (secret: string | null | undefined) => ['demo-link', 'page', secret] as const;

export function useDemoLinkPage(secret: string | null | undefined) {
  return useQuery({
    queryKey: pageKey(secret),
    queryFn: () => demoLinkApi.page(secret as string),
    enabled: !!secret,
    retry: false,
    // Opening is counted once per visit, not on every focus
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
}

/** The asking: the same shape as Try it's, so ChatTryTab's lines work the same */
export function useDemoLinkAsk(secret: string) {
  return useMutation({
    mutationFn: (input: { message: string; conversationId?: string | null }) => demoLinkApi.ask({ secret, ...input }),
  });
}

export function useDemoInterest(secret: string | null | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: DemoInterestData) => demoLinkApi.interest(data),
    // Marked sent without reading the page again (a read counts as an opening)
    onSuccess: () => queryClient.setQueryData(pageKey(secret), (page: DemoLinkPage | undefined) => page && { ...page, interestSent: true }),
  });
}

export function useOfferedPlans() {
  return useQuery({ queryKey: ['plans', 'offered'], queryFn: plansApi.getOffered, staleTime: 60 * 60_000 });
}
