import * as Contracts from '@tradeloom/contracts';
import { fetchParsed } from './client';
import type { CreateShopLocationData, UpdateShopLocationData } from '@/types';

// The shop's locations: addresses, contacts and opening hours
export const locationApi = {
  getAll: (token: string) => fetchParsed(Contracts.ShopLocationListSchema, '/locations', { token }),

  create: (token: string, data: CreateShopLocationData) =>
    fetchParsed(Contracts.ShopLocationSchema, '/locations', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  update: (token: string, id: string, data: UpdateShopLocationData) =>
    fetchParsed(Contracts.ShopLocationSchema, `/locations/${id}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  reorder: (token: string, ids: string[]) =>
    fetchParsed(Contracts.ShopLocationListSchema, '/locations/reorder', {
      method: 'PUT',
      token,
      body: JSON.stringify({ ids }),
    }),

  delete: (token: string, id: string) =>
    fetchParsed(Contracts.SuccessResponseSchema, `/locations/${id}`, { method: 'DELETE', token }),
};
