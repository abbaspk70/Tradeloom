import { z } from 'zod';
import * as Contracts from '@tradeloom/contracts';
import { fetchParsed } from './client';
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
export type ProviderMetadataResponse = Contracts.ProviderMetadata;
export type TargetTypeResponse = Contracts.TargetTypeDefinition;
export type TargetSubtypeResponse = Contracts.TargetSubtypeDefinition;
export type FieldDefinitionResponse = Contracts.FieldDefinition;
export type TransformerResponse = Contracts.TransformerDefinition;
export type ResourceTypeResponse = Contracts.ResourceTypeSummary;
export type CredentialFieldResponse = Contracts.CredentialFieldDefinition;
export type CredentialSchemaResponse = Contracts.CredentialSchema;

export const providerMetadataApi = {
  getAllProviders: (token: string) =>
    fetchParsed(z.array(Contracts.ProviderMetadataSchema), '/integrations/providers', { token }),

  getTargetTypes: (token: string, provider: string) =>
    fetchParsed(z.array(Contracts.TargetTypeDefinitionSchema), `/integrations/providers/${provider}/target-types`, { token }),

  getTargetFields: (token: string, provider: string, targetType: string) =>
    fetchParsed(z.array(Contracts.FieldDefinitionSchema), `/integrations/providers/${provider}/target-types/${targetType}/fields`, { token }),

  getTransformers: (token: string, provider: string) =>
    fetchParsed(z.array(Contracts.TransformerDefinitionSchema), `/integrations/providers/${provider}/transformers`, { token }),

  getCredentialSchema: (token: string, provider: string) =>
    fetchParsed(Contracts.CredentialSchemaSchema.nullable(), `/integrations/providers/${provider}/credential-schema`, { token }),

  /**
   * Get dynamic subtypes for a target type (e.g., metaobject types from Shopify)
   * Requires a connectionId to use the connection's credentials for API calls
   */
  getTargetSubtypes: (token: string, connectionId: string, targetType: string) =>
    fetchParsed(z.array(Contracts.TargetSubtypeDefinitionSchema), `/integrations/providers/connections/${connectionId}/target-types/${targetType}/subtypes`,
      { token },
    ),

  /**
   * Get fields for a dynamic subtype (e.g., fields for a specific metaobject type)
   * Requires a connectionId to use the connection's credentials for API calls
   */
  getTargetSubtypeFields: (token: string, connectionId: string, targetType: string, subtype: string) =>
    fetchParsed(z.array(Contracts.FieldDefinitionSchema), `/integrations/providers/connections/${connectionId}/target-types/${targetType}/subtypes/${subtype}/fields`,
      { token },
    ),
};

export type ResourceTypeKeyResponse = Contracts.ResourceTypeKey;

export const resourceTypeApi = {
  getAll: (token: string) =>
    fetchParsed(z.array(Contracts.ResourceTypeSummarySchema), '/integrations/resource-types', { token }),

  getFields: (token: string, resourceType: string) =>
    fetchParsed(z.array(Contracts.FieldDefinitionSchema), `/integrations/resource-types/${resourceType}/fields`, { token }),

  getKeys: (token: string, resourceType: string) =>
    fetchParsed(z.array(Contracts.ResourceTypeKeySchema), `/integrations/resource-types/${resourceType}/keys`, { token }),
};
