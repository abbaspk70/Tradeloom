'use client';

import { createContext, useContext, useEffect, useState, useCallback, ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { authApi, ApiError } from '@/lib/api';
import type { User, AuthTokens } from '@/types';

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<void>;
  signup: (data: {
    email: string;
    password: string;
    firstName: string;
    lastName: string;
    companyName: string;
    companySlug: string;
  }) => Promise<void>;
  logout: () => void;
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

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [mounted, setMounted] = useState(false);
  const router = useRouter();

  // Ensure we only run on client
  useEffect(() => {
    setMounted(true);
  }, []);

  const getToken = useCallback(() => {
    const tokens = getStoredTokens();
    return tokens?.accessToken || null;
  }, []);

  const getTenantId = useCallback(() => {
    return user?.tenantId || getStoredTenantId();
  }, [user?.tenantId]);

  const fetchUser = useCallback(async (token: string) => {
    try {
      // Token refresh is now handled automatically by the API layer
      const userData = await authApi.me(token);
      setUser(userData as User);
      // Store tenant ID for API calls
      if (userData.tenantId) {
        storeTenantId(userData.tenantId);
      }
    } catch (error) {
      // If we get here after the API layer's refresh attempt failed,
      // clear tokens and user state
      clearTokens();
      setUser(null);
    }
  }, []);

  useEffect(() => {
    if (!mounted) return;

    const tokens = getStoredTokens();
    if (tokens?.accessToken) {
      fetchUser(tokens.accessToken).finally(() => setIsLoading(false));
    } else {
      setIsLoading(false);
    }
  }, [mounted, fetchUser]);

  const login = async (email: string, password: string) => {
    const tokens = await authApi.login({ email, password });
    storeTokens(tokens);
    await fetchUser(tokens.accessToken);
    router.push('/dashboard');
  };

  const signup = async (data: {
    email: string;
    password: string;
    firstName: string;
    lastName: string;
    companyName: string;
    companySlug: string;
  }) => {
    const tokens = await authApi.signup(data);
    storeTokens(tokens);
    await fetchUser(tokens.accessToken);
    router.push('/dashboard');
  };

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
        logout,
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

