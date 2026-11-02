import { z } from 'zod';
import * as Contracts from '@tradeloom/contracts';
import { fetchParsed } from './client';
import type { CreateCustomFieldData, UpdateCustomFieldData } from '@/types';

// Fields the shop adds to repair types and repairs
export const customFieldApi = {
  getAll: (token: string) =>
    fetchParsed(z.array(Contracts.CustomFieldResponseSchema), '/custom-fields', { token }),

  create: (token: string, data: CreateCustomFieldData) =>
    fetchParsed(Contracts.CustomFieldResponseSchema, '/custom-fields', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  update: (token: string, id: string, data: UpdateCustomFieldData) =>
    fetchParsed(Contracts.CustomFieldResponseSchema, `/custom-fields/${id}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  reorder: (token: string, ids: string[]) =>
    fetchParsed(z.array(Contracts.CustomFieldResponseSchema), '/custom-fields/reorder', {
      method: 'PUT',
      token,
      body: JSON.stringify({ ids }),
    }),

  // How many repair types and repairs hold a value, for the delete confirmation
  usage: (token: string, id: string) =>
    fetchParsed(Contracts.CustomFieldUsageSchema, `/custom-fields/${id}/usage`, { token }),

  // cascade confirms clearing the field's values (409 otherwise)
  delete: (token: string, id: string, options: { cascade?: boolean } = {}) =>
    fetchParsed(Contracts.SuccessResponseSchema, `/custom-fields/${id}${options.cascade ? '?cascade=true' : ''}`, {
      method: 'DELETE',
      token,
    }),
};
