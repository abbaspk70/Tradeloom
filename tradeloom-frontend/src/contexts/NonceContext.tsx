'use client';

import { setNonce } from 'get-nonce';
import { createContext, useContext } from 'react';

// This response's CSP nonce (src/proxy.ts), for markup the page writes itself: the chat
// preview's srcdoc frame inherits the page's policy, so its script tag needs the nonce
const NonceContext = createContext<string | undefined>(undefined);

export function NonceProvider({ nonce, children }: { nonce: string | undefined; children: React.ReactNode }) {
  // Radix's dialogs and sheets lock the page's scrolling with a <style> element
  // (react-remove-scroll), which takes its nonce from get-nonce: set before any of them opens
  if (nonce) setNonce(nonce);
  return <NonceContext.Provider value={nonce}>{children}</NonceContext.Provider>;
}

export function useNonce(): string | undefined {
  return useContext(NonceContext);
}
