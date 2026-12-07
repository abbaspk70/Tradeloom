import { z } from 'zod';
import * as Contracts from '@tradeloom/contracts';
import { fetchAllPages, fetchParsed, toQueryString } from './client';
import type {
  CreateTradeInQuestionData,
  SaveTradeInPageTemplatesData,
  SaveTradeInPageTextData,
  SaveTradeInPricesData,
  TradeInPriceImportRow,
  TradeInRequestStatus,
  UpdateTradeInQuestionData,
  UpdateTradeInRequestData,
} from '@/types';

// Trade-in: base prices, questions and the offer per device (docs/design/trade-in.md)
export const tradeInApi = {
  getSettings: (token: string) =>
    fetchParsed(Contracts.TradeInSettingsResponseSchema, '/trade-in/settings', { token }),

  saveSettings: (token: string, roundingStep: number) =>
    fetchParsed(Contracts.TradeInSettingsResponseSchema, '/trade-in/settings', {
      method: 'PUT',
      token,
      body: JSON.stringify({ roundingStep }),
    }),

  getQuestions: (token: string) =>
    fetchParsed(z.array(Contracts.TradeInQuestionResponseSchema), '/trade-in/questions', { token }),

  createQuestion: (token: string, data: CreateTradeInQuestionData) =>
    fetchParsed(Contracts.TradeInQuestionResponseSchema, '/trade-in/questions', {
      method: 'POST',
      token,
      body: JSON.stringify(data),
    }),

  updateQuestion: (token: string, id: string, data: UpdateTradeInQuestionData) =>
    fetchParsed(Contracts.TradeInQuestionResponseSchema, `/trade-in/questions/${id}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  reorderQuestions: (token: string, ids: string[]) =>
    fetchParsed(z.array(Contracts.TradeInQuestionResponseSchema), '/trade-in/questions/reorder', {
      method: 'PUT',
      token,
      body: JSON.stringify({ ids }),
    }),

  deleteQuestion: (token: string, id: string) =>
    fetchParsed(Contracts.SuccessResponseSchema, `/trade-in/questions/${id}`, {
      method: 'DELETE',
      token,
    }),

  getPrices: (token: string, query: { entityId?: string; page?: number; limit?: number } = {}) =>
    fetchParsed(Contracts.TradeInBasePricePageSchema, `/trade-in/prices${toQueryString(query)}`, { token }),

  // Every price, for the CSV export
  getAllPrices: (token: string) =>
    fetchAllPages((page, limit) => tradeInApi.getPrices(token, { page, limit })),

  // The entity's whole list: sizes left out lose their price
  savePrices: (token: string, entityId: string, data: SaveTradeInPricesData) =>
    fetchParsed(z.array(Contracts.TradeInBasePriceResponseSchema), `/trade-in/prices/${entityId}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  importPrices: (token: string, rows: TradeInPriceImportRow[]) =>
    fetchParsed(Contracts.TradeInPriceImportResultSchema, '/trade-in/prices/import', {
      method: 'POST',
      token,
      body: JSON.stringify({ rows }),
    }),

  // One device as its picker sees it
  device: (token: string, entityId: string) =>
    fetchParsed(Contracts.TradeInDeviceSchema, `/trade-in/devices/${entityId}`, { token }),

  // Requests: the store's sale baskets
  getPageTemplates: (token: string) =>
    fetchParsed(Contracts.TradeInPageTemplatesResponseSchema, '/trade-in/page-templates', { token }),

  savePageTemplates: (token: string, data: SaveTradeInPageTemplatesData) =>
    fetchParsed(Contracts.TradeInPageTemplatesResponseSchema, '/trade-in/page-templates', {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  getPage: (token: string, entityId: string) =>
    fetchParsed(Contracts.TradeInPageResponseSchema, `/trade-in/pages/${entityId}`, { token }),

  savePage: (token: string, entityId: string, data: SaveTradeInPageTextData) =>
    fetchParsed(Contracts.TradeInPageResponseSchema, `/trade-in/pages/${entityId}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  getRequests: (
    token: string,
    query: { page?: number; limit?: number; status?: TradeInRequestStatus; search?: string } = {},
  ) => fetchParsed(Contracts.TradeInRequestPageSchema, `/trade-in/requests${toQueryString(query)}`, { token }),

  getRequest: (token: string, id: string) =>
    fetchParsed(Contracts.TradeInRequestResponseSchema, `/trade-in/requests/${id}`, { token }),

  updateRequest: (token: string, id: string, data: UpdateTradeInRequestData) =>
    fetchParsed(Contracts.TradeInRequestResponseSchema, `/trade-in/requests/${id}`, {
      method: 'PUT',
      token,
      body: JSON.stringify(data),
    }),

  deleteRequest: (token: string, id: string) =>
    fetchParsed(Contracts.SuccessResponseSchema, `/trade-in/requests/${id}`, {
      method: 'DELETE',
      token,
    }),
};
