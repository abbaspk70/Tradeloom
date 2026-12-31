'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { DeleteUnusedStoredImagesResult, UnusedStoredImages } from '@tradeloom/contracts';
import { apiTokenApi, emailTemplateApi, imageApi } from '@/lib/api';
import { tenantKey } from '@/lib/query/keys';
import { useTenantApi } from '@/lib/query/use-tenant-api';
import type { ApiToken, CreateApiTokenData, EmailKind, EmailTemplate, SaveEmailTemplateData } from '@/types';

// Settings → Emails, Image storage and API tokens (step 4f part 3): their reads and changes

export function useEmailTemplates() {
  const { tenantId, withToken } = useTenantApi();
  return useQuery({
    queryKey: tenantKey(tenantId, 'emailTemplates'),
    queryFn: withToken<EmailTemplate[]>((token) => emailTemplateApi.getAll(token)),
    enabled: !!tenantId,
  });
}

/** Saves an email's own text (data) or goes back to the default (null); the answer replaces it in the list */
export function useSaveEmailTemplate() {
  const { tenantId, withToken } = useTenantApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ kind, data }: { kind: EmailKind; data: SaveEmailTemplateData | null }) =>
      withToken((token) => (data ? emailTemplateApi.save(token, kind, data) : emailTemplateApi.reset(token, kind)))(),
    onSuccess: (saved) =>
      queryClient.setQueryData<EmailTemplate[]>(tenantKey(tenantId, 'emailTemplates'), (list) =>
        list?.map((template) => (template.kind === saved.kind ? saved : template)),
      ),
  });
}

/** The email as it would be sent with this text (an example request, the shop's details); allowed to everyone */
export function useEmailPreview() {
  const { withToken } = useTenantApi();
  return useMutation({
    mutationFn: ({ kind, data }: { kind: EmailKind; data: SaveEmailTemplateData }) => withToken((token) => emailTemplateApi.preview(token, kind, data))(),
  });
}

export function useUnusedImages() {
  const { tenantId, withToken } = useTenantApi();
  return useQuery({
    queryKey: tenantKey(tenantId, 'unusedImages'),
    queryFn: withToken<UnusedStoredImages>((token) => imageApi.unusedStored(token)),
    enabled: !!tenantId,
  });
}

// The API deletes up to 100 images per request
const DELETE_CHUNK = 100;

/** Deletes the chosen images still unused, 100 per request, and reads the list again */
export function useDeleteUnusedImages() {
  const { tenantId, withToken } = useTenantApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (publicIds: string[]) =>
      withToken(async (token) => {
        const total: DeleteUnusedStoredImagesResult = { deleted: 0, skipped: 0, failed: [] };
        for (let start = 0; start < publicIds.length; start += DELETE_CHUNK) {
          const part = await imageApi.deleteUnusedStored(token, publicIds.slice(start, start + DELETE_CHUNK));
          total.deleted += part.deleted;
          total.skipped += part.skipped;
          total.failed.push(...part.failed);
        }
        return total;
      })(),
    onSettled: () => queryClient.invalidateQueries({ queryKey: tenantKey(tenantId, 'unusedImages') }),
  });
}

/** The shop's tokens (admins), or with `mine` the person's own tokens and connected apps */
export function useApiTokens(mine: boolean) {
  const { tenantId, withToken } = useTenantApi();
  return useQuery({
    queryKey: tenantKey(tenantId, 'apiTokens', mine ? 'mine' : 'all'),
    queryFn: withToken<ApiToken[]>((token) => (mine ? apiTokenApi.getMine(token) : apiTokenApi.getAll(token))),
    enabled: !!tenantId,
  });
}

function useTokensChanged() {
  const { tenantId } = useTenantApi();
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: tenantKey(tenantId, 'apiTokens') });
}

/** A new token; the answer holds the token itself, which the API never returns again */
export function useCreateApiToken() {
  const { withToken } = useTenantApi();
  const changed = useTokensChanged();
  return useMutation({
    mutationFn: (data: CreateApiTokenData) => withToken((token) => apiTokenApi.create(token, data))(),
    onSuccess: changed,
  });
}

export function useRevokeApiToken(mine: boolean) {
  const { withToken } = useTenantApi();
  const changed = useTokensChanged();
  return useMutation({
    mutationFn: (id: string) => withToken((token) => (mine ? apiTokenApi.revokeMine(token, id) : apiTokenApi.revoke(token, id)))(),
    onSuccess: changed,
  });
}
