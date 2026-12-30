import { NextResponse, type NextRequest } from 'next/server';
import { contentSecurityPolicy, newNonce } from '@/lib/content-security-policy';
import { APP_URL } from '@/lib/site';

// Every page gets a Content-Security-Policy with a nonce of its own: Next.js reads it from the
// request's header and puts it on its scripts; the root layout passes it to our chat's script.
// The other security headers are in next.config.ts.
export function proxy(request: NextRequest) {
  const nonce = newNonce();
  const policy = contentSecurityPolicy({
    nonce,
    isDev: process.env.NODE_ENV !== 'production',
    app: new URL(APP_URL).origin,
  });

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', policy);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', policy);
  return response;
}

export const config = {
  matcher: [
    // The home page on its own: under a base path (/preview) the pattern below misses it
    '/',
    {
      // Pages only: not the built files or files with an extension (icon.svg), not prefetches
      source: '/((?!_next/static|_next/image|.*\\.[a-zA-Z0-9]+$).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
