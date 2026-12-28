import { NextResponse, type NextRequest } from 'next/server';
import { apiOrigin, contentSecurityPolicy, newNonce } from '@/lib/content-security-policy';

// Every page gets a Content-Security-Policy with a nonce of its own: Next.js reads it from the
// request's header and puts it on its scripts; the root layout passes it on (NonceContext) to
// the chat preview's frame. The other security headers are in next.config.ts.
export function proxy(request: NextRequest) {
  const nonce = newNonce();
  const policy = contentSecurityPolicy({
    nonce,
    isDev: process.env.NODE_ENV !== 'production',
    api: apiOrigin(process.env.NEXT_PUBLIC_API_URL),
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
    {
      // Pages only: not the built files, the image optimiser or files in public/ (chat-widget.js,
      // favicon.ico), which are no documents; not prefetches (no HTML)
      source: '/((?!_next/static|_next/image|.*\\.[a-zA-Z0-9]+$).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
