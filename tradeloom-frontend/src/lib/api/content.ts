import type { z } from 'zod';
import * as Contracts from '@tradeloom/contracts';
import { fetchParsed, toQueryString } from './client';
import type {
  ContentChangeSetPageQuery,
  EntityChangeSetPageQuery,
  TradeInChangeSetPageQuery,
  ChatChangeSetPageQuery,
  SaveContentGuidelinesData,
  ServiceChangeSetPageQuery,
} from '@/types';

// Change sets an API client (the content agent) drafted; nothing changes until an admin approves
export const contentDraftApi = {
  getPage: (token: string, query: ContentChangeSetPageQuery = {}) =>
    fetchParsed(Contracts.ContentChangeSetPageSchema, `/content-drafts${toQueryString(query)}`, { token }),

  getOne: (token: string, id: string) =>
    fetchParsed(Contracts.ContentChangeSetSchema, `/content-drafts/${id}`, { token }),

  /**
   * Applies the set's drafts in order, leaving out those excluded (admins only).
   * seenUpdatedAt: the set's updatedAt as shown; a set changed since is a 409.
   */
  approve: (token: string, id: string, excludeDraftIds: string[], seenUpdatedAt: string) =>
    fetchParsed(Contracts.ContentChangeSetSchema, `/content-drafts/${id}/approve`, {
      method: 'POST',
      token,
      body: JSON.stringify({ excludeDraftIds, seenUpdatedAt }),
    }),

  reject: (token: string, id: string) =>
    fetchParsed(Contracts.ContentChangeSetSchema, `/content-drafts/${id}/reject`, { method: 'POST', token }),

  /**
   * Replaces one draft with the admin's edit (admins only; same record).
   * seenUpdatedAt: the set's updatedAt as shown; a set changed since is a 409.
   */
  editDraft: (
    token: string,
    id: string,
    draftId: string,
    body: z.input<typeof Contracts.EditContentDraftSchema>,
  ) =>
    fetchParsed(Contracts.ContentChangeSetSchema, `/content-drafts/${id}/drafts/${draftId}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(body),
    }),
};

// Change sets of changes to existing services, service types and options; applied when an admin approves
export const serviceDraftApi = {
  getPage: (token: string, query: ServiceChangeSetPageQuery = {}) =>
    fetchParsed(Contracts.ServiceChangeSetPageSchema, `/service-drafts${toQueryString(query)}`, { token }),

  getOne: (token: string, id: string) =>
    fetchParsed(Contracts.ServiceChangeSetSchema, `/service-drafts/${id}`, { token }),

  /**
   * Applies the set's drafts in order, leaving out those excluded (admins only).
   * seenUpdatedAt: the set's updatedAt as shown; a set changed since is a 409.
   */
  approve: (token: string, id: string, excludeDraftIds: string[], seenUpdatedAt: string) =>
    fetchParsed(Contracts.ServiceChangeSetSchema, `/service-drafts/${id}/approve`, {
      method: 'POST',
      token,
      body: JSON.stringify({ excludeDraftIds, seenUpdatedAt }),
    }),

  reject: (token: string, id: string) =>
    fetchParsed(Contracts.ServiceChangeSetSchema, `/service-drafts/${id}/reject`, { method: 'POST', token }),

  /**
   * Replaces one draft with the admin's edit (admins only; same record).
   * seenUpdatedAt: the set's updatedAt as shown; a set changed since is a 409.
   */
  editDraft: (
    token: string,
    id: string,
    draftId: string,
    body: z.input<typeof Contracts.EditServiceDraftSchema>,
  ) =>
    fetchParsed(Contracts.ServiceChangeSetSchema, `/service-drafts/${id}/drafts/${draftId}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(body),
    }),
};

// Change sets of new entities; created when an admin approves
export const entityDraftApi = {
  getPage: (token: string, query: EntityChangeSetPageQuery = {}) =>
    fetchParsed(Contracts.EntityChangeSetPageSchema, `/entity-drafts${toQueryString(query)}`, { token }),

  getOne: (token: string, id: string) => fetchParsed(Contracts.EntityChangeSetSchema, `/entity-drafts/${id}`, { token }),

  /**
   * Creates the set's entities in order, leaving out those excluded (admins only).
   * seenUpdatedAt: the set's updatedAt as shown; a set changed since is a 409.
   */
  approve: (token: string, id: string, excludeDraftIds: string[], seenUpdatedAt: string) =>
    fetchParsed(Contracts.EntityChangeSetSchema, `/entity-drafts/${id}/approve`, {
      method: 'POST',
      token,
      body: JSON.stringify({ excludeDraftIds, seenUpdatedAt }),
    }),

  reject: (token: string, id: string) =>
    fetchParsed(Contracts.EntityChangeSetSchema, `/entity-drafts/${id}/reject`, { method: 'POST', token }),
};

// Change sets of trade-in price lists; saved when an admin approves
export const tradeInDraftApi = {
  getPage: (token: string, query: TradeInChangeSetPageQuery = {}) =>
    fetchParsed(Contracts.TradeInChangeSetPageSchema, `/trade-in-drafts${toQueryString(query)}`, { token }),

  getOne: (token: string, id: string) =>
    fetchParsed(Contracts.TradeInChangeSetSchema, `/trade-in-drafts/${id}`, { token }),

  /**
   * Saves the set's price lists in order, leaving out those excluded (admins only).
   * seenUpdatedAt: the set's updatedAt as shown; a set changed since is a 409.
   */
  approve: (token: string, id: string, excludeDraftIds: string[], seenUpdatedAt: string) =>
    fetchParsed(Contracts.TradeInChangeSetSchema, `/trade-in-drafts/${id}/approve`, {
      method: 'POST',
      token,
      body: JSON.stringify({ excludeDraftIds, seenUpdatedAt }),
    }),

  reject: (token: string, id: string) =>
    fetchParsed(Contracts.TradeInChangeSetSchema, `/trade-in-drafts/${id}/reject`, { method: 'POST', token }),
};

// Change sets of the chatbot's questions and answers and a chat-only shop's own services;
// saved when an admin approves
export const chatDraftApi = {
  getPage: (token: string, query: ChatChangeSetPageQuery = {}) =>
    fetchParsed(Contracts.ChatChangeSetPageSchema, `/chat-drafts${toQueryString(query)}`, { token }),

  getOne: (token: string, id: string) =>
    fetchParsed(Contracts.ChatChangeSetSchema, `/chat-drafts/${id}`, { token }),

  /** Saves the set's drafts in order, leaving out those excluded; a set changed since seenUpdatedAt is a 409 */
  approve: (token: string, id: string, excludeDraftIds: string[], seenUpdatedAt: string) =>
    fetchParsed(Contracts.ChatChangeSetSchema, `/chat-drafts/${id}/approve`, {
      method: 'POST',
      token,
      body: JSON.stringify({ excludeDraftIds, seenUpdatedAt }),
    }),

  reject: (token: string, id: string) =>
    fetchParsed(Contracts.ChatChangeSetSchema, `/chat-drafts/${id}/reject`, { method: 'POST', token }),
};

// The shop's rules for content the agent writes, and the SEO text lengths drafts are checked against
export const contentGuidelinesApi = {
  // The defaults (updatedAt null) until the shop saves its own
  get: (token: string) =>
    fetchParsed(Contracts.ContentGuidelinesSchema, '/business-profile/content-guidelines', { token }),

  save: (token: string, data: SaveContentGuidelinesData) =>
    fetchParsed(Contracts.ContentGuidelinesSchema, '/business-profile/content-guidelines', {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),
};
