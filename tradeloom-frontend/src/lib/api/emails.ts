import * as Contracts from '@tradeloom/contracts';
import { fetchParsed, toQueryString } from './client';
import type { EmailKind, EmailListQuery, SaveEmailTemplateData } from '@/types';

// The emails sent about a record, and "Send again" for a failed one (docs/design/emails.md)
export const emailApi = {
  getFor: (token: string, query: EmailListQuery) =>
    fetchParsed(Contracts.EmailMessageListSchema, `/emails${toQueryString(query)}`, { token }),

  retry: (token: string, id: string) =>
    fetchParsed(Contracts.SuccessResponseSchema, `/emails/${id}/retry`, { method: 'POST', token }),
};

// The shop's texts of its emails (Settings → Emails): admins save and reset, everyone previews
export const emailTemplateApi = {
  getAll: (token: string) => fetchParsed(Contracts.EmailTemplateListSchema, '/email-templates', { token }),

  save: (token: string, kind: EmailKind, data: SaveEmailTemplateData) =>
    fetchParsed(Contracts.EmailTemplateSchema, `/email-templates/${kind}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  reset: (token: string, kind: EmailKind) =>
    fetchParsed(Contracts.EmailTemplateSchema, `/email-templates/${kind}`, { method: 'DELETE', token }),

  preview: (token: string, kind: EmailKind, data: SaveEmailTemplateData) =>
    fetchParsed(Contracts.EmailPreviewSchema, `/email-templates/${kind}/preview`, {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),
};
