import { z } from 'zod';
import * as Contracts from '@tradeloom/contracts';
import { fetchApi, fetchParsed } from './client';
import type {
  CreateExternalConnectionData,
  UpdateExternalConnectionData,
} from '@/types';

// External Connection API
export const externalConnectionApi = {
  getAll: (token: string) =>
    fetchParsed(z.array(Contracts.ExternalConnectionResponseSchema), '/integrations/connections', { token }),

  getOne: (token: string, id: string) =>
    fetchParsed(Contracts.ExternalConnectionResponseSchema, `/integrations/connections/${id}`, { token }),

  getByProvider: (token: string, provider: string) =>
    fetchParsed(Contracts.ExternalConnectionResponseSchema, `/integrations/connections/provider/${provider}`, { token }),

  create: (token: string, data: CreateExternalConnectionData) =>
    fetchParsed(Contracts.ExternalConnectionResponseSchema, '/integrations/connections', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  update: (token: string, id: string, data: UpdateExternalConnectionData) =>
    fetchParsed(Contracts.ExternalConnectionResponseSchema, `/integrations/connections/${id}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  delete: (token: string, id: string) =>
    fetchParsed(Contracts.SuccessResponseSchema, `/integrations/connections/${id}`, {
      method: 'DELETE',
      token,
    }),
};

// Provider Metadata API
export interface ProviderMetadataResponse {
  key: string;
  name: string;
  description?: string;
  logo?: string;
  docsUrl?: string;
}

export interface TargetTypeResponse {
  key: string;
  label: string;
  description?: string;
  isDynamic?: boolean;
  subtypeLabel?: string;
  hasMetafields?: boolean;
}

export interface TargetSubtypeResponse {
  key: string;
  label: string;
  description?: string;
}

export interface FieldDefinitionResponse {
  key: string;
  label: string;
  type: string;
  group?: string;
  required?: boolean;
  description?: string;
}

export interface TransformerResponse {
  key: string;
  label: string;
  description?: string;
  configSchema?: Record<string, unknown>;
}

export interface ResourceTypeResponse {
  key: string;
  label: string;
  description?: string;
}

export interface CredentialFieldResponse {
  key: string;
  label: string;
  type: 'string' | 'password' | 'url';
  required: boolean;
  placeholder?: string;
  description?: string;
}

export interface CredentialSchemaResponse {
  fields: CredentialFieldResponse[];
}

export const providerMetadataApi = {
  getAllProviders: (token: string) =>
    fetchApi<ProviderMetadataResponse[]>('/integrations/providers', { token }),

  getTargetTypes: (token: string, provider: string) =>
    fetchApi<TargetTypeResponse[]>(`/integrations/providers/${provider}/target-types`, { token }),

  getTargetFields: (token: string, provider: string, targetType: string) =>
    fetchApi<FieldDefinitionResponse[]>(`/integrations/providers/${provider}/target-types/${targetType}/fields`, { token }),

  getTransformers: (token: string, provider: string) =>
    fetchApi<TransformerResponse[]>(`/integrations/providers/${provider}/transformers`, { token }),

  getCredentialSchema: (token: string, provider: string) =>
    fetchApi<CredentialSchemaResponse>(`/integrations/providers/${provider}/credential-schema`, { token }),

  /**
   * Get dynamic subtypes for a target type (e.g., metaobject types from Shopify)
   * Requires a connectionId to use the connection's credentials for API calls
   */
  getTargetSubtypes: (token: string, connectionId: string, targetType: string) =>
    fetchApi<TargetSubtypeResponse[]>(
      `/integrations/providers/connections/${connectionId}/target-types/${targetType}/subtypes`,
      { token },
    ),

  /**
   * Get fields for a dynamic subtype (e.g., fields for a specific metaobject type)
   * Requires a connectionId to use the connection's credentials for API calls
   */
  getTargetSubtypeFields: (token: string, connectionId: string, targetType: string, subtype: string) =>
    fetchApi<FieldDefinitionResponse[]>(
      `/integrations/providers/connections/${connectionId}/target-types/${targetType}/subtypes/${subtype}/fields`,
      { token },
    ),
};

export interface ResourceTypeKeyResponse {
  key: string;
  label: string;
}

export const resourceTypeApi = {
  getAll: (token: string) =>
    fetchApi<ResourceTypeResponse[]>('/integrations/resource-types', { token }),

  getFields: (token: string, resourceType: string) =>
    fetchApi<FieldDefinitionResponse[]>(`/integrations/resource-types/${resourceType}/fields`, { token }),

  getKeys: (token: string, resourceType: string) =>
    fetchApi<ResourceTypeKeyResponse[]>(`/integrations/resource-types/${resourceType}/keys`, { token }),
};
