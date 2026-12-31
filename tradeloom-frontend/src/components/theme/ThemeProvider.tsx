'use client';

import { ThemeProvider as NextThemesProvider } from 'next-themes';
import { usePathname } from 'next/navigation';
import { Toaster } from '@/components/ui/toast';
import { useNonce } from '@/contexts/NonceContext';
import { THEME_STORAGE_KEY, followsThemeChoice } from '@/lib/theme';

// The theme class on <html> before the first paint (next-themes' script carries the CSP
// nonce); screens not yet moved are forced light (src/lib/theme.ts)
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
      storageKey={THEME_STORAGE_KEY}
      forcedTheme={followsThemeChoice(pathname) ? undefined : 'light'}
      nonce={useNonce()}
    >
      {children}
      <Toaster />
    </NextThemesProvider>
  );
}
