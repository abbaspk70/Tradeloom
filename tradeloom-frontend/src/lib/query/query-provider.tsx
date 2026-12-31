'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';

// Data through TanStack Query (docs/design/dashboard-redesign.md → Foundations 1): one cache
// for the dashboard, read again when the window regains focus. Query keys start with the
// tenant id (tenantKey), so a second shop in the same browser never reads the first's data.
export function QueryProvider({ children }: { children: React.ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: 30_000, refetchOnWindowFocus: true, retry: 1 },
        },
      }),
  );
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
