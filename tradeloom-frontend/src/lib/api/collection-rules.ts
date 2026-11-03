import { z } from 'zod';
import * as Contracts from '@tradeloom/contracts';
import { fetchParsed } from './client';

// Collection Rule Set Template types and API
export type CollectionRuleSetTemplateRule = z.infer<typeof Contracts.CollectionRuleTemplateRuleSchema>;

export type CollectionRuleSetTemplateResponse = Contracts.CollectionRuleSetTemplateResponse;

export type CreateCollectionRuleSetTemplateDto = z.input<typeof Contracts.CreateCollectionRuleSetTemplateSchema>;

export type UpdateCollectionRuleSetTemplateDto = z.input<typeof Contracts.UpdateCollectionRuleSetTemplateSchema>;

export const collectionRuleSetTemplateApi = {
  getAll: (token: string, provider?: string, resourceType?: string) => {
    const params = new URLSearchParams();
    if (provider) params.append('provider', provider);
    if (resourceType) params.append('resourceType', resourceType);
    const query = params.toString() ? `?${params.toString()}` : '';
    return fetchParsed(z.array(Contracts.CollectionRuleSetTemplateResponseSchema), `/integrations/collection-rule-set-templates${query}`,
      { token }
    );
  },

  getOne: (token: string, id: string) =>
    fetchParsed(Contracts.CollectionRuleSetTemplateResponseSchema, `/integrations/collection-rule-set-templates/${id}`,
      { token }
    ),

  create: (token: string, dto: CreateCollectionRuleSetTemplateDto) =>
    fetchParsed(Contracts.CollectionRuleSetTemplateResponseSchema, '/integrations/collection-rule-set-templates',
      { method: 'POST', token, body: JSON.stringify(dto) }
    ),

  update: (token: string, id: string, dto: UpdateCollectionRuleSetTemplateDto) =>
    fetchParsed(Contracts.CollectionRuleSetTemplateResponseSchema, `/integrations/collection-rule-set-templates/${id}`,
      { method: 'PUT', token, body: JSON.stringify(dto) }
    ),

  delete: (token: string, id: string) =>
    fetchParsed(Contracts.SuccessResponseSchema, `/integrations/collection-rule-set-templates/${id}`, {
      method: 'DELETE',
      token,
    }),
};

// Collection Rule Override types and API
export type CollectionRuleOverrideRule = z.infer<typeof Contracts.CollectionRuleOverrideRuleSchema>;

export type CollectionRuleOverrideResponse = Contracts.CollectionRuleOverrideResponse;

export type CreateCollectionRuleOverrideDto = z.input<typeof Contracts.CreateCollectionRuleOverrideSchema>;

export type UpdateCollectionRuleOverrideDto = z.input<typeof Contracts.UpdateCollectionRuleOverrideSchema>;

export const collectionRuleOverrideApi = {
  getAll: (token: string, provider?: string, syncResourceId?: string) => {
    const params = new URLSearchParams();
    if (provider) params.append('provider', provider);
    if (syncResourceId) params.append('syncResourceId', syncResourceId);
    const query = params.toString() ? `?${params.toString()}` : '';
    return fetchParsed(z.array(Contracts.CollectionRuleOverrideResponseSchema), `/integrations/collection-rule-overrides${query}`,
      { token }
    );
  },

  getOne: (token: string, id: string) =>
    fetchParsed(Contracts.CollectionRuleOverrideResponseSchema, `/integrations/collection-rule-overrides/${id}`,
      { token }
    ),

  create: (token: string, dto: CreateCollectionRuleOverrideDto) =>
    fetchParsed(Contracts.CollectionRuleOverrideResponseSchema, '/integrations/collection-rule-overrides',
      { method: 'POST', token, body: JSON.stringify(dto) }
    ),

  update: (token: string, id: string, dto: UpdateCollectionRuleOverrideDto) =>
    fetchParsed(Contracts.CollectionRuleOverrideResponseSchema, `/integrations/collection-rule-overrides/${id}`,
      { method: 'PUT', token, body: JSON.stringify(dto) }
    ),

  delete: (token: string, id: string) =>
    fetchParsed(Contracts.SuccessResponseSchema, `/integrations/collection-rule-overrides/${id}`, {
      method: 'DELETE',
      token,
    }),
};
