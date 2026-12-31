import { z } from 'zod';
import type { ApiErrorCode, ApiErrorValues } from '@tradeloom/contracts';
import type { AuthTokens } from '@/types';
import { errorCode, errorText } from './error-text';
export const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';
const TOKEN_KEY = 'auth_tokens';
const TENANT_KEY = 'tenant_id';

export interface FetchOptions extends RequestInit {
  token?: string;
  skipAuthRefresh?: boolean;
}

function getStoredTenantId(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(TENANT_KEY);
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    // The gateway's x-correlation-id: finds this request in every service's logs
    public correlationId?: string,
    // The error's code (API_ERRORS) and values; `message` is already its text in the reader's language
    public code?: ApiErrorCode,
    public values?: ApiErrorValues,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function toApiError(response: Response): Promise<ApiError> {
  const body: unknown = await response.json().catch(() => null);
  const correlationId = response.headers.get('x-correlation-id') ?? undefined;
  // In the reader's language; server failures show the reference so a report can be traced
  const message = errorText({ status: response.status, body, correlationId });
  const { code, values } = errorCode(body);
  return new ApiError(response.status, message, correlationId, code, values);
}

// Token refresh state management
let isRefreshing = false;
let refreshPromise: Promise<AuthTokens> | null = null;

function getStoredTokens(): AuthTokens | null {
  if (typeof window === 'undefined') return null;
  try {
    const stored = localStorage.getItem(TOKEN_KEY);
    return stored ? JSON.parse(stored) : null;
  } catch {
    return null;
  }
}

function storeTokens(tokens: AuthTokens) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(TOKEN_KEY, JSON.stringify(tokens));
}

function clearStoredTokens() {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(TOKEN_KEY);
}

async function refreshTokens(): Promise<AuthTokens> {
  const tokens = getStoredTokens();
  if (!tokens?.refreshToken) {
    throw new ApiError(401, 'No refresh token available');
  }

  const response = await fetch(`${API_URL}/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken: tokens.refreshToken }),
  });

  if (!response.ok) {
    clearStoredTokens();
    throw new ApiError(401, 'Session expired. Please log in again.');
  }

  const newTokens = await response.json();
  storeTokens(newTokens);
  return newTokens;
}

export async function fetchApi<T>(endpoint: string, options: FetchOptions = {}): Promise<T> {
  const { token, skipAuthRefresh, ...fetchOptions } = options;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  const authToken = token || getStoredTokens()?.accessToken;
  if (authToken) {
    headers['Authorization'] = `Bearer ${authToken}`;
  }

  // Add tenant ID header for multi-tenant isolation
  const tenantId = getStoredTenantId();
  if (tenantId) {
    headers['x-tenant-id'] = tenantId;
  }

  const response = await fetch(`${API_URL}${endpoint}`, {
    ...fetchOptions,
    headers,
  });

  // Handle 401 with automatic token refresh
  if (response.status === 401 && !skipAuthRefresh && authToken) {
    // Prevent multiple simultaneous refresh attempts
    if (!isRefreshing) {
      isRefreshing = true;
      refreshPromise = refreshTokens();
    }

    let newTokens: AuthTokens;
    try {
      newTokens = await refreshPromise!;
    } catch (refreshError) {
      // Only a failed refresh ends the session: an error of the retried request is the screen's
      // (a wrong current password answers 401 too)
      if (typeof window !== 'undefined') {
        clearStoredTokens();
        // Outside React there is no router, and a full load also drops every page's in-memory state of the ended session
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        window.location.href = '/login';
      }
      throw refreshError;
    } finally {
      isRefreshing = false;
      refreshPromise = null;
    }

    // Retry the original request with the new token
    headers['Authorization'] = `Bearer ${newTokens.accessToken}`;
    const retryResponse = await fetch(`${API_URL}${endpoint}`, {
      ...fetchOptions,
      headers,
    });
    if (!retryResponse.ok) {
      throw await toApiError(retryResponse);
    }
    const text = await retryResponse.text();
    return text ? JSON.parse(text) : (null as T);
  }

  if (!response.ok) {
    throw await toApiError(response);
  }

  // Handle empty responses
  const text = await response.text();
  return text ? JSON.parse(text) : (null as T);
}

/** `?a=1&b=x` from the defined values, or '' when there are none. */
export function toQueryString(params: Record<string, string | number | boolean | null | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.append(key, String(value));
  }
  const query = search.toString();
  return query ? `?${query}` : '';
}

/**
 * Every row of a paginated endpoint, fetched page by page at the maximum page size.
 * For whole-list actions such as CSV export; screens show one page at a time.
 */
export async function fetchAllPages<T>(
  fetchPage: (page: number, limit: number) => Promise<{ data: T[]; meta: { totalPages: number } }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let page = 1; ; page++) {
    const result = await fetchPage(page, 100);
    rows.push(...result.data);
    if (page >= result.meta.totalPages) return rows;
  }
}

/** The API answered with a shape its contract in @tradeloom/contracts does not allow. */
export class ResponseContractError extends Error {
  constructor(public endpoint: string, public issues: string) {
    super(`Unexpected response from the server (${endpoint})`);
    this.name = 'ResponseContractError';
  }
}

/**
 * fetchApi for an endpoint whose response schema lives in @tradeloom/contracts.
 * A response that does not match is an error in every environment: the details go to
 * the console, the caller gets a ResponseContractError. The parsed value is returned,
 * so undeclared fields are dropped. Parsing a 1000-row list costs a few milliseconds.
 */
export async function fetchParsed<S extends z.ZodType>(
  schema: S,
  endpoint: string,
  options: FetchOptions = {},
): Promise<z.infer<S>> {
  const data = await fetchApi<unknown>(endpoint, options);
  const result = schema.safeParse(data);
  if (!result.success) {
    const label = `${options.method ?? 'GET'} ${endpoint}`;
    const issues = z.prettifyError(result.error);
    console.error(`[api] ${label}: response does not match its contract\n${issues}`);
    throw new ResponseContractError(label, issues);
  }
  return result.data;
}
