import { BRAND_NAME } from "@tradeloom/brand";
import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { Geist_Mono, Instrument_Sans } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
import { AuthProvider } from "@/contexts/AuthContext";
import { NonceProvider } from "@/contexts/NonceContext";
import { I18nProvider } from "@/i18n/I18nProvider";
import { UI_LANGUAGE_COOKIE, pickUiLanguage } from "@/i18n/language";
import { MESSAGES } from "@/i18n/messages";

// The theme's typeface (docs/design/ui-rules.md → 3), self-hosted by next/font
const instrumentSans = Instrument_Sans({
  variable: "--font-instrument-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: BRAND_NAME,
  description: "Products, content and services, synced to your stores",
};

// Reading the request makes every page dynamic: a page built in advance would have no
// nonce, and the Content-Security-Policy (src/proxy.ts) would block its scripts
export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const requestHeaders = await headers();
  const nonce = requestHeaders.get("x-nonce") ?? undefined;
  // The person's choice (a cookie), else the browser's language (docs/design/languages.md)
  const locale = pickUiLanguage((await cookies()).get(UI_LANGUAGE_COOKIE)?.value, requestHeaders.get("accept-language"));
  return (
    // suppressHydrationWarning: next-themes sets the theme class before React hydrates
    <html lang={locale} suppressHydrationWarning>
      <body
        className={`${instrumentSans.variable} ${geistMono.variable} antialiased bg-gray-50`}
      >
        <NonceProvider nonce={nonce}>
          <I18nProvider locale={locale} messages={MESSAGES[locale]}>
            <ThemeProvider>
              <AuthProvider>{children}</AuthProvider>
            </ThemeProvider>
          </I18nProvider>
        </NonceProvider>
      </body>
    </html>
  );
}
