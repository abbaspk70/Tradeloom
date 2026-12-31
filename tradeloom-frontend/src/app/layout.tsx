import { BRAND_NAME } from "@tradeloom/brand";
import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/contexts/AuthContext";
import { NonceProvider } from "@/contexts/NonceContext";
import { I18nProvider } from "@/i18n/I18nProvider";
import { UI_LANGUAGE_COOKIE, pickUiLanguage } from "@/i18n/language";
import { MESSAGES } from "@/i18n/messages";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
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
    <html lang={locale}>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased bg-gray-50`}
      >
        <NonceProvider nonce={nonce}>
          <I18nProvider locale={locale} messages={MESSAGES[locale]}>
            <AuthProvider>{children}</AuthProvider>
          </I18nProvider>
        </NonceProvider>
      </body>
    </html>
  );
}
