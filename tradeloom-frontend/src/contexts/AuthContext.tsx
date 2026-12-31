'use client';

import { createContext, useContext, useEffect, useState, useCallback, useSyncExternalStore, ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { authApi, teamApi } from '@/lib/api';
import { safeNextPath } from '@/lib/next-path';
import type { User, AuthTokens, SignupData } from '@/types';

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  /** Signs in, then goes to `next` (a path on this site) or the dashboard */
  login: (email: string, password: string, next?: string | null) => Promise<void>;
  /** Waiting for the operator, waiting for the owner's confirmed email, or signed in */
  signup: (data: SignupData) => Promise<'waiting-approval' | 'waiting-email' | 'signed-in'>;
  /** Accepts a team invitation (its link's token) and signs the new member in */
  acceptInvite: (token: string, password: string) => Promise<void>;
  logout: () => void;
  /** Reads the signed-in person again (after they changed their own name or email) */
  refreshUser: () => Promise<void>;
  getToken: () => string | null;
  getTenantId: () => string | null;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const TOKEN_KEY = 'auth_tokens';
const TENANT_KEY = 'tenant_id';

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
  localStorage.setItem(TOKEN_KEY, JSON.stringify(tokens));
}

function clearTokens() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(TENANT_KEY);
}

function getStoredTenantId(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(TENANT_KEY);
}

function storeTenantId(tenantId: string) {
  localStorage.setItem(TENANT_KEY, tenantId);
}

// Nothing to subscribe to: only whether this render runs in the browser
const subscribeToNothing = () => () => {};

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  // Whether the stored token's user has been looked up (or failed to be)
  const [userChecked, setUserChecked] = useState(false);
  const router = useRouter();

  // Tokens live in localStorage: false on the server and while hydrating, then true
  const mounted = useSyncExternalStore(subscribeToNothing, () => true, () => false);
  const hasStoredToken = mounted && !!getStoredTokens()?.accessToken;
  const isLoading = !mounted || (hasStoredToken && !userChecked);

  const getToken = useCallback(() => {
    const tokens = getStoredTokens();
    return tokens?.accessToken || null;
  }, []);

  const getTenantId = useCallback(() => {
    return user?.tenantId || getStoredTenantId();
  }, [user?.tenantId]);

  // Sets state only when the answer arrives
  const fetchUser = useCallback(
    (token: string) =>
      // Token refresh is handled by the API layer
      authApi
        .me(token)
        .then((userData) => {
          setUser(userData as User);
          // Store tenant ID for API calls
          if (userData.tenantId) storeTenantId(userData.tenantId);
        })
        .catch(() => {
          // The API layer's refresh attempt failed: clear tokens and user state
          clearTokens();
          setUser(null);
        })
        .finally(() => setUserChecked(true)),
    [],
  );

  useEffect(() => {
    if (!mounted) return;
    const tokens = getStoredTokens();
    if (tokens?.accessToken) fetchUser(tokens.accessToken);
  }, [mounted, fetchUser]);

  const login = async (email: string, password: string, next?: string | null) => {
    const tokens = await authApi.login({ email, password });
    storeTokens(tokens);
    await fetchUser(tokens.accessToken);
    router.push(safeNextPath(next));
  };

  const signup = async (data: SignupData) => {
    const result = await authApi.signup(data);
    // The shop waits (docs/design/signup-approval.md): no session yet
    if (result.status === 'pending') return result.waitsFor === 'email' ? 'waiting-email' : 'waiting-approval';
    const tokens = { accessToken: result.accessToken, refreshToken: result.refreshToken, expiresIn: result.expiresIn };
    storeTokens(tokens);
    await fetchUser(tokens.accessToken);
    router.push('/dashboard');
    return 'signed-in';
  };

  const acceptInvite = async (token: string, password: string) => {
    const tokens = await teamApi.accept(token, password);
    storeTokens(tokens);
    await fetchUser(tokens.accessToken);
    router.push('/dashboard');
  };

  const refreshUser = useCallback(() => {
    const token = getToken();
    return token ? fetchUser(token) : Promise.resolve();
  }, [getToken, fetchUser]);

  const logout = () => {
    clearTokens();
    setUser(null);
    router.push('/login');
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated: !!user,
        login,
        signup,
        acceptInvite,
        logout,
        refreshUser,
        getToken,
        getTenantId,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

