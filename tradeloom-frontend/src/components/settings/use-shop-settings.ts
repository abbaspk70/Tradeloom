'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { businessProfileApi, contentGuidelinesApi, locationApi } from '@/lib/api';
import { tenantKey } from '@/lib/query/keys';
import { useTenantApi } from '@/lib/query/use-tenant-api';
import type { BusinessProfile, ContentGuidelines, CreateShopLocationData, SaveBusinessProfileData, SaveContentGuidelinesData, ShopLocation } from '@/types';

// The shop's own details (Settings → Business, Locations, Content guidelines). The home's chat
// checklist reads the profile and the locations, and Leads the locations, so a change refreshes
// them too.

/** The chat checklist's query, which counts the profile and the locations */
const chatSetupKey = (tenantId: string) => tenantKey(tenantId, 'chat', 'setup');

export function useBusinessProfile() {
  const { tenantId, withToken } = useTenantApi();
  return useQuery({
    queryKey: tenantKey(tenantId, 'businessProfile'),
    queryFn: withToken<BusinessProfile | null>((token) => businessProfileApi.get(token)),
    enabled: !!tenantId,
  });
}

export function useSaveBusinessProfile() {
  const { tenantId, withToken } = useTenantApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: SaveBusinessProfileData) => withToken((token) => businessProfileApi.save(token, data))(),
    onSuccess: (saved) => {
      queryClient.setQueryData(tenantKey(tenantId, 'businessProfile'), saved);
      void queryClient.invalidateQueries({ queryKey: chatSetupKey(tenantId) });
    },
  });
}

/** The shop's locations in their order: a shop with several filters leads by one */
export function useLocations() {
  const { tenantId, withToken } = useTenantApi();
  return useQuery({
    queryKey: tenantKey(tenantId, 'locations'),
    queryFn: withToken<ShopLocation[]>((token) => locationApi.getAll(token)),
    enabled: !!tenantId,
    staleTime: 5 * 60_000,
  });
}

/** A change to the locations: the list read again (or set from the answer), and the checklist */
function useLocationChange<Variables, Result>(call: (token: string, variables: Variables) => Promise<Result>, listOf?: (result: Result) => ShopLocation[]) {
  const { tenantId, withToken } = useTenantApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (variables: Variables) => withToken((token) => call(token, variables))(),
    onSuccess: (result) => {
      if (listOf) queryClient.setQueryData(tenantKey(tenantId, 'locations'), listOf(result));
      else void queryClient.invalidateQueries({ queryKey: tenantKey(tenantId, 'locations') });
      void queryClient.invalidateQueries({ queryKey: chatSetupKey(tenantId) });
    },
  });
}

/** A new location (id null) or a change to one; PUT takes the same fields as POST */
export const useSaveLocation = () =>
  useLocationChange((token, { id, data }: { id: string | null; data: CreateShopLocationData }) =>
    id ? locationApi.update(token, id, data) : locationApi.create(token, data),
  );

/** The locations in a new order; the answer is the list */
export const useReorderLocations = () => useLocationChange((token, ids: string[]) => locationApi.reorder(token, ids), (list) => list);

export const useDeleteLocation = () => useLocationChange((token, id: string) => locationApi.delete(token, id));

export function useContentGuidelines() {
  const { tenantId, withToken } = useTenantApi();
  return useQuery({
    queryKey: tenantKey(tenantId, 'contentGuidelines'),
    queryFn: withToken<ContentGuidelines>((token) => contentGuidelinesApi.get(token)),
    enabled: !!tenantId,
  });
}

export function useSaveContentGuidelines() {
  const { tenantId, withToken } = useTenantApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: SaveContentGuidelinesData) => withToken((token) => contentGuidelinesApi.save(token, data))(),
    onSuccess: (saved) => queryClient.setQueryData(tenantKey(tenantId, 'contentGuidelines'), saved),
  });
}
