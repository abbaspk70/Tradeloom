import type { Page, Request } from '@playwright/test';
import {
  ChatChangeSetPageSchema,
  ChatLeadPageSchema,
  ContentChangeSetPageSchema,
  CurrentUserResponseSchema,
  EMPTY_OPERATOR_PROFILE,
  EntityChangeSetPageSchema,
  OfferedPlanListSchema,
  OperatorProfileSchema,
  ServiceChangeSetPageSchema,
  TradeInChangeSetPageSchema,
  type CurrentUserResponse,
  type OfferedPlan,
} from '@tradeloom/contracts';
import type { z } from 'zod';

// The fake API the screen tests run against (docs/design/dashboard-redesign.md → Gaps found in
// review, 5): every answer is parsed with the contract's own schema first, so a fake that
// drifts from the API fails the test instead of passing it. An address it does not know
// answers 404, so a screen test names every endpoint its screen reads.

export interface FakeShop {
  user: Partial<CurrentUserResponse> & Pick<CurrentUserResponse, 'role' | 'features'>;
  plans?: OfferedPlan[];
  newLeads?: number;
  pendingDrafts?: number;
}

export const TENANT_ID = 'tenant-e2e';

/** A test's own answer to a request's body and address: a status and a body (already the contract's shape) */
export type FakeRoute = (body: unknown, url: URL) => { status?: number; body?: unknown };

/** An API error as the gateway sends it, with its code (API_ERRORS) */
export const apiErrorBody = (status: number, code: string, message: string) => ({ statusCode: status, message, error: 'Error', code });

export interface FakeApi {
  /** Error reports the browser sent */
  reports: unknown[];
  /** Every request the fake answered from a test's own routes, with its body */
  sent: { route: string; body: unknown }[];
}

export const PLANS: OfferedPlan[] = [
  { key: 'chat', name: 'Chat', features: ['chat'], monthlyMessages: 1000, chatServices: 200, prices: [] },
  { key: 'chat_pro', name: 'Chat Pro', features: ['chat', 'catalog'], monthlyMessages: 3000, chatServices: 200, prices: [] },
];

const page = (total: number) => ({ data: [], meta: { total, page: 1, limit: 1, totalPages: total ? total : 0 } });
const answer = <S extends z.ZodType>(schema: S, value: unknown) => schema.parse(value);

/**
 * Answers the API from contract-checked fixtures, signed in as the shop's person (or signed
 * out with `null`); `extra` adds a test's own routes ('POST /auth/signup')
 */
export async function fakeApi(browserPage: Page, shop: FakeShop | null, extra: Record<string, FakeRoute> = {}): Promise<FakeApi> {
  const reports: unknown[] = [];
  const sent: FakeApi['sent'] = [];
  const signedIn = shop ?? { user: { role: 'USER' as const, features: [] } };
  const user = answer(CurrentUserResponseSchema, {
    id: 'user-e2e',
    email: 'person@example.test',
    firstName: 'Alva',
    lastName: 'Berg',
    isOwner: signedIn.user.role === 'TENANT_ADMIN',
    isActive: true,
    lastLoginAt: null,
    emailVerifiedAt: '2026-12-01T10:00:00.000Z',
    language: null,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    tenantId: TENANT_ID,
    tenantName: 'Mobilfixarna',
    ...signedIn.user,
  });
  const drafts = shop?.pendingDrafts ?? 0;
  const routes: Record<string, () => unknown> = {
    ...(shop ? { 'GET /auth/me': () => user } : {}),
    'GET /plans': () => answer(OfferedPlanListSchema, shop?.plans ?? PLANS),
    'GET /company': () => answer(OperatorProfileSchema, EMPTY_OPERATOR_PROFILE),
    'GET /chat/leads': () => answer(ChatLeadPageSchema, page(shop?.newLeads ?? 0)),
    'GET /chat-drafts': () => answer(ChatChangeSetPageSchema, page(drafts)),
    'GET /content-drafts': () => answer(ContentChangeSetPageSchema, page(0)),
    'GET /service-drafts': () => answer(ServiceChangeSetPageSchema, page(0)),
    'GET /entity-drafts': () => answer(EntityChangeSetPageSchema, page(0)),
    'GET /trade-in-drafts': () => answer(TradeInChangeSetPageSchema, page(0)),
  };

  if (shop) {
    await browserPage.addInitScript((tenantId) => {
      // Init scripts run in every frame; the chat preview's sandboxed frame has no storage
      if (window !== window.top) return;
      localStorage.setItem('auth_tokens', JSON.stringify({ accessToken: 'e2e-access', refreshToken: 'e2e-refresh', expiresIn: 900 }));
      localStorage.setItem('tenant_id', tenantId);
    }, TENANT_ID);
  }

  await browserPage.route(/\/api\//, async (route, request: Request) => {
    const url = new URL(request.url());
    const path = url.pathname.replace(/^.*?\/api/, '');
    if (request.method() === 'POST' && path === '/client-errors') {
      reports.push(request.postDataJSON());
      await route.fulfill({ status: 204 });
      return;
    }
    const key = `${request.method()} ${path}`;
    const own = extra[key];
    if (own) {
      const body: unknown = request.postData() ? request.postDataJSON() : null;
      sent.push({ route: key, body });
      const reply = own(body, url);
      await route.fulfill({ status: reply.status ?? 200, contentType: 'application/json', body: JSON.stringify(reply.body === undefined ? {} : reply.body) });
      return;
    }
    const handler = routes[key];
    if (!handler) {
      await route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ statusCode: 404, message: `Not in the fake API: ${request.method()} ${path}` }) });
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(handler()) });
  });
  return { reports, sent };
}
