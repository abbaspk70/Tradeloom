import type { Metadata } from 'next';
import { headers } from 'next/headers';
import Script from 'next/script';
import './globals.css';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { APP_URL, BRAND, CHAT_KEY, PREVIEW } from '@/lib/site';

export const metadata: Metadata = {
  title: `${BRAND}: chatten som svarar på dina kunders frågor`,
  description:
    'En chatt på din hemsida som svarar på pris- och öppettidsfrågor dygnet runt, med dina egna priser, och skickar dig kunderna som vill boka.',
  ...(PREVIEW && { robots: { index: false, follow: false } }),
};

// Reading the request renders each page per request: a page built ahead would have no nonce,
// and the Content-Security-Policy (src/proxy.ts) would block its scripts. The prices stay
// cached for an hour (loadPlans).
export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    <html lang="sv">
      <body className="flex min-h-screen flex-col bg-stone-50 text-stone-900 antialiased">
        <a href="#innehall" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:rounded focus:bg-white focus:px-3 focus:py-2">
          Till innehållet
        </a>
        <SiteHeader />
        <main id="innehall" className="flex-1">
          {children}
        </main>
        <SiteFooter />
        {/* Our own chat (a chat-only shop of ours) answers questions about the product */}
        {CHAT_KEY && <Script src={`${APP_URL}/chat-widget.js`} data-key={CHAT_KEY} strategy="afterInteractive" nonce={nonce} />}
      </body>
    </html>
  );
}
