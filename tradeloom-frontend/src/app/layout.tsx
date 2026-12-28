import type { Metadata } from "next";
import { headers } from "next/headers";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/contexts/AuthContext";
import { NonceProvider } from "@/contexts/NonceContext";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Tradeloom",
  description: "Products, content and services, synced to your stores",
};

// Reading the request makes every page dynamic: a page built in advance would have no
// nonce, and the Content-Security-Policy (src/proxy.ts) would block its scripts
export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html lang="en">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased bg-gray-50`}
      >
        <NonceProvider nonce={nonce}>
          <AuthProvider>{children}</AuthProvider>
        </NonceProvider>
      </body>
    </html>
  );
}
