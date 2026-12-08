import * as Contracts from '@tradeloom/contracts';
import { fetchParsed, toQueryString } from './client';
import type { EmailListQuery } from '@/types';

// The emails sent about a record, and "Send again" for a failed one (docs/design/emails.md)
export const emailApi = {
  getFor: (token: string, query: EmailListQuery) =>
    fetchParsed(Contracts.EmailMessageListSchema, `/emails${toQueryString(query)}`, { token }),

  retry: (token: string, id: string) =>
    fetchParsed(Contracts.SuccessResponseSchema, `/emails/${id}/retry`, { method: 'POST', token }),
};
