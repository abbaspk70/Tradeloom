import { separatorForLocale } from '@/lib/csv';
import type { CsvSeparator } from '@/lib/csv';
import * as Contracts from '@tradeloom/contracts';
import { fetchParsed } from './client';
import type { SaveBusinessProfileData } from '@/types';

// The shop's name, contacts, booking link and the language of the labels sent to stores
export const businessProfileApi = {
  // null until the shop saves one
  get: (token: string) => fetchParsed(Contracts.BusinessProfileResponseSchema, '/business-profile', { token }),

  /** The CSV separator for the shop's language; without a profile its default, sv-SE. */
  csvSeparator: async (token: string): Promise<CsvSeparator> =>
    separatorForLocale((await businessProfileApi.get(token))?.locale ?? 'sv-SE'),

  save: (token: string, data: SaveBusinessProfileData) =>
    fetchParsed(Contracts.BusinessProfileSchema, '/business-profile', {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),
};
