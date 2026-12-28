'use client';

import { createContext, useContext } from 'react';

// This response's CSP nonce (src/proxy.ts), for markup the page writes itself: the chat
// preview's srcdoc frame inherits the page's policy, so its script tag needs the nonce
const NonceContext = createContext<string | undefined>(undefined);

export function NonceProvider({ nonce, children }: { nonce: string | undefined; children: React.ReactNode }) {
  return <NonceContext.Provider value={nonce}>{children}</NonceContext.Provider>;
}

export function useNonce(): string | undefined {
  return useContext(NonceContext);
}
