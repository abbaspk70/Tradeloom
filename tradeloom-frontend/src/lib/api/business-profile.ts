import * as Contracts from '@tradeloom/contracts';
import { fetchParsed } from './client';
import type { SaveBusinessProfileData } from '@/types';

// The shop's name, contacts, booking link and the language of the labels sent to stores
export const businessProfileApi = {
  // null until the shop saves one
  get: (token: string) => fetchParsed(Contracts.BusinessProfileResponseSchema, '/business-profile', { token }),

  save: (token: string, data: SaveBusinessProfileData) =>
    fetchParsed(Contracts.BusinessProfileSchema, '/business-profile', {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),
};
