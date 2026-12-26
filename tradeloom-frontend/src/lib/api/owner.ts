import * as Contracts from '@tradeloom/contracts';
import { fetchParsed, toQueryString } from './client';
import type { OwnerShopsPageQuery } from '@/types';

// Tradeloom's owner area (docs/design/billing.md § 1): super admins only
export const ownerApi = {
  getShops: (token: string, query: OwnerShopsPageQuery = {}) =>
    fetchParsed(Contracts.OwnerShopPageSchema, `/owner/shops${toQueryString(query)}`, { token }),
};
