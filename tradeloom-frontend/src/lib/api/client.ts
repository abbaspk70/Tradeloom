import { z } from 'zod';
const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';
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
  constructor(public status: number, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

// Token refresh state management
let isRefreshing = false;
let refreshPromise: Promise<{ accessToken: string; refreshToken: string; expiresIn: number }> | null = null;

function getStoredTokens(): { accessToken: string; refreshToken: string; expiresIn: number } | null {
  if (typeof window === 'undefined') return null;
  try {
    const stored = localStorage.getItem(TOKEN_KEY);
    return stored ? JSON.parse(stored) : null;
  } catch {
    return null;
  }
}

function storeTokens(tokens: { accessToken: string; refreshToken: string; expiresIn: number }) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(TOKEN_KEY, JSON.stringify(tokens));
}

function clearStoredTokens() {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(TOKEN_KEY);
}

async function refreshTokens(): Promise<{ accessToken: string; refreshToken: string; expiresIn: number }> {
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

    try {
      const newTokens = await refreshPromise!;
      isRefreshing = false;
      refreshPromise = null;

      // Retry the original request with new token
      headers['Authorization'] = `Bearer ${newTokens.accessToken}`;
      const retryResponse = await fetch(`${API_URL}${endpoint}`, {
        ...fetchOptions,
        headers,
      });

      if (!retryResponse.ok) {
        const error = await retryResponse.json().catch(() => ({ message: 'An error occurred' }));
        throw new ApiError(retryResponse.status, error.message || 'An error occurred');
      }

      const text = await retryResponse.text();
      return text ? JSON.parse(text) : (null as T);
    } catch (refreshError) {
      isRefreshing = false;
      refreshPromise = null;

      // Redirect to login on refresh failure
      if (typeof window !== 'undefined') {
        clearStoredTokens();
        window.location.href = '/login';
      }
      throw refreshError;
    }
  }

  if (!response.ok) {
    const error = await response.json().catch(() => ({ message: 'An error occurred' }));
    throw new ApiError(response.status, error.message || 'An error occurred');
  }

  // Handle empty responses
  const text = await response.text();
  return text ? JSON.parse(text) : (null as T);
}

/**
 * fetchApi for an endpoint whose response schema lives in @tradeloom/contracts.
 * Warn-only for now: outside production a mismatch is logged and the response is
 * returned unchanged, so a harmless extra or missing field cannot break a screen.
 * Production skips the check, so large lists pay no parsing cost.
 */
export async function fetchParsed<S extends z.ZodType>(
  schema: S,
  endpoint: string,
  options: FetchOptions = {},
): Promise<z.infer<S>> {
  const data = await fetchApi<unknown>(endpoint, options);
  if (process.env.NODE_ENV !== 'production') {
    const result = schema.safeParse(data);
    if (!result.success) {
      console.warn(
        `[api] ${options.method ?? 'GET'} ${endpoint}: response does not match its contract\n${z.prettifyError(result.error)}`,
      );
    }
  }
  return data as z.infer<S>;
}
