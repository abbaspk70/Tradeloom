import * as Contracts from '@tradeloom/contracts';
import { fetchParsed, toQueryString } from './client';
import type {
  ChatTryMessageData,
  CreateDemoData,
  CreatePlanData,
  DemoInterestData,
  DemoLinkAskData,
  DemoSuggestionsData,
  HandOverDemoData,
  ImportChatSimpleServicesData,
  OwnerPayingPageQuery,
  OwnerShopsPageQuery,
  PlanPriceInput,
  SaveBillingSettingsData,
  SaveRetentionSettingsData,
  SaveOperatorProfileData,
  SavePlanData,
  SetShopPlanData,
} from '@/types';

const json = (body: unknown) => JSON.stringify(body);

// Tradeloom's owner area (docs/design/billing.md § 1): super admins only
export const ownerApi = {
  getShops: (token: string, query: OwnerShopsPageQuery = {}) =>
    fetchParsed(Contracts.OwnerShopPageSchema, `/owner/shops${toQueryString(query)}`, { token }),

  /** The Billing screen: income per month, recurring income, states, failed payments, cancellations */
  getBilling: (token: string) => fetchParsed(Contracts.OwnerBillingSchema, '/owner/billing', { token }),

  /** Who pays what: shops with a running Stripe subscription, by name */
  getPaying: (token: string, query: OwnerPayingPageQuery = {}) =>
    fetchParsed(Contracts.OwnerPayingPageSchema, `/owner/billing/paying${toQueryString(query)}`, { token }),

  /** The plan; free: given by Tradeloom; deal: its own messages, features and note (null removes it) */
  setShopPlan: (token: string, tenantId: string, data: SetShopPlanData) =>
    fetchParsed(Contracts.ShopPlanSchema, `/owner/shops/${tenantId}/plan`, {
      method: 'PUT',
      token,
      body: json(data),
    }),

  getPlans: (token: string) => fetchParsed(Contracts.OwnerPlanListSchema, '/owner/plans', { token }),

  createPlan: (token: string, data: CreatePlanData) =>
    fetchParsed(Contracts.OwnerPlanSchema, '/owner/plans', { method: 'POST', token, body: json(data) }),

  /** Name, offered, and the features and messages every shop on it gets at once */
  updatePlan: (token: string, key: string, data: SavePlanData) =>
    fetchParsed(Contracts.OwnerPlanSchema, `/owner/plans/${key}`, { method: 'PUT', token, body: json(data) }),

  /** Changed amounts become new prices; shops paying the old one keep it */
  setPlanPrices: (token: string, key: string, prices: PlanPriceInput[]) =>
    fetchParsed(Contracts.OwnerPlanSchema, `/owner/plans/${key}/prices`, {
      method: 'PUT',
      token,
      body: json({ prices }),
    }),

  reorderPlans: (token: string, keys: string[]) =>
    fetchParsed(Contracts.OwnerPlanListSchema, '/owner/plans/order', { method: 'PUT', token, body: json({ keys }) }),

  /** Paying shops on an earlier price of the plan (B6d) */
  getPriceMoves: (token: string, key: string) =>
    fetchParsed(Contracts.PriceMovesSchema, `/owner/plans/${key}/price-moves`, { token }),

  /** Email them now; Stripe moves them to the current price after the notice */
  startPriceMoves: (token: string, key: string) =>
    fetchParsed(Contracts.PriceMoveStartedSchema, `/owner/plans/${key}/price-moves`, { method: 'POST', token }),

  deletePlan: (token: string, key: string) =>
    fetchParsed(Contracts.SuccessResponseSchema, `/owner/plans/${key}`, { method: 'DELETE', token }),

  getBillingSettings: (token: string) =>
    fetchParsed(Contracts.BillingSettingsSchema, '/owner/billing-settings', { token }),

  saveBillingSettings: (token: string, data: SaveBillingSettingsData) =>
    fetchParsed(Contracts.BillingSettingsSchema, '/owner/billing-settings', {
      method: 'PUT',
      token,
      body: json(data),
    }),

  getRetentionSettings: (token: string) =>
    fetchParsed(Contracts.RetentionSettingsSchema, '/owner/retention-settings', { token }),

  saveRetentionSettings: (token: string, data: SaveRetentionSettingsData) =>
    fetchParsed(Contracts.RetentionSettingsSchema, '/owner/retention-settings', {
      method: 'PUT',
      token,
      body: json(data),
    }),

  saveCompany: (token: string, data: SaveOperatorProfileData) =>
    fetchParsed(Contracts.OperatorProfileSchema, '/owner/company', {
      method: 'PUT',
      token,
      body: json(data),
    }),
};

// Demo shops (docs/design/go-to-market.md → M3): super admins only
export const demosApi = {
  list: (token: string) => fetchParsed(Contracts.DemoListSchema, '/owner/demos', { token }),

  /** Makes the demo and reads its website (site null: the read failed, Read the site again) */
  create: (token: string, data: CreateDemoData) =>
    fetchParsed(Contracts.CreatedDemoSchema, '/owner/demos', { method: 'POST', token, body: json(data) }),

  readSite: (token: string, tenantId: string) =>
    fetchParsed(Contracts.DemoSiteReadSchema, `/owner/demos/${tenantId}/read-site`, { method: 'POST', token }),

  pages: (token: string, tenantId: string) =>
    fetchParsed(Contracts.ChatWebPageListResponseSchema, `/owner/demos/${tenantId}/pages`, { token }),

  /** The demo's Try it, counted in its Demo plan's messages */
  tryMessage: (token: string, tenantId: string, data: ChatTryMessageData) =>
    fetchParsed(Contracts.ChatReplyResponseSchema, `/owner/demos/${tenantId}/try`, { method: 'POST', token, body: json(data) }),

  /** Invites the owner; the plan starts when they accept */
  handOver: (token: string, tenantId: string, data: HandOverDemoData) =>
    fetchParsed(Contracts.DemoSchema, `/owner/demos/${tenantId}/hand-over`, { method: 'POST', token, body: json(data) }),

  /** Keeps the demo 30 days from today (never shortens it) */
  /** Its own services and prices (option C: prices its pages do not show) */
  services: (token: string, tenantId: string) =>
    fetchParsed(Contracts.ChatSimpleServiceListResponseSchema, `/owner/demos/${tenantId}/services`, { token }),

  /** A CSV file's services, as a chat-only shop's Import CSV (a dry run writes nothing) */
  importServices: (token: string, tenantId: string, data: ImportChatSimpleServicesData) =>
    fetchParsed(Contracts.ChatSimpleServiceImportResultSchema, `/owner/demos/${tenantId}/services/import`, {
      method: 'POST',
      token,
      body: json(data),
    }),

  extend: (token: string, tenantId: string) => fetchParsed(Contracts.DemoSchema, `/owner/demos/${tenantId}/extend`, { method: 'POST', token }),

  delete: (token: string, tenantId: string) =>
    fetchParsed(Contracts.SuccessResponseSchema, `/owner/demos/${tenantId}`, { method: 'DELETE', token }),

  /** The demo's link (go-to-market.md → M3b): its state, the requests and what was asked */
  link: (token: string, tenantId: string) => fetchParsed(Contracts.DemoLinkStateSchema, `/owner/demos/${tenantId}/link`, { token }),

  /** A new link: the secret once; an earlier link stops working */
  makeLink: (token: string, tenantId: string) =>
    fetchParsed(Contracts.DemoLinkMadeSchema, `/owner/demos/${tenantId}/link`, { method: 'POST', token }),

  linkOff: (token: string, tenantId: string) =>
    fetchParsed(Contracts.SuccessResponseSchema, `/owner/demos/${tenantId}/link`, { method: 'DELETE', token }),

  saveSuggestions: (token: string, tenantId: string, data: DemoSuggestionsData) =>
    fetchParsed(Contracts.SuccessResponseSchema, `/owner/demos/${tenantId}/suggestions`, { method: 'PUT', token, body: json(data) }),
};

// A demo's page (public: the link's secret in each body, never in an address a server logs)
export const demoLinkApi = {
  page: (secret: string) => fetchParsed(Contracts.DemoLinkPageSchema, '/demo-link/page', { method: 'POST', body: json({ secret }) }),

  ask: (data: DemoLinkAskData) => fetchParsed(Contracts.ChatReplyResponseSchema, '/demo-link/ask', { method: 'POST', body: json(data) }),

  interest: (data: DemoInterestData) =>
    fetchParsed(Contracts.SuccessResponseSchema, '/demo-link/interest', { method: 'POST', body: json(data) }),
};

// Tradeloom's own company details (public: the sign-in pages' foot, the sidebar, the owner area)
export const companyApi = {
  get: () => fetchParsed(Contracts.OperatorProfileSchema, '/company'),
};

// The plans new shops can choose (public: the signup page)
export const plansApi = {
  getOffered: () => fetchParsed(Contracts.OfferedPlanListSchema, '/plans'),
};
