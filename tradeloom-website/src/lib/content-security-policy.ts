// The website's Content-Security-Policy (root CLAUDE.md → Standard Practice → Security headers),
// sent by src/proxy.ts with a new nonce per request, as the dashboard does. Hashes of the inline
// scripts were no option: Next.js's inline scripts carry each page's data (the prices), so they
// change whenever the plans do. A new host a page loads from goes into this policy in the same change.

/** A random nonce for one response (128 bits, base64). */
export function newNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes));
}

export function contentSecurityPolicy({ nonce, isDev, app }: { nonce: string; isDev: boolean; app: string }): string {
  return [
    "default-src 'self'",
    // Only scripts carrying this response's nonce (Next.js's own and our chat's script tag) and
    // what they load ('strict-dynamic'). The development server also evaluates code.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ''}`,
    // Style elements only with the nonce (the chat widget's takes its script tag's); style
    // attributes stay allowed. The development server injects its style elements without one.
    ...(isDev ? ["style-src 'self' 'unsafe-inline'"] : [`style-src 'self' 'nonce-${nonce}'`, "style-src-attr 'unsafe-inline'"]),
    // The chat's logo may be on Cloudinary
    "img-src 'self' data: https:",
    "font-src 'self' data:",
    // Our chat talks to the app's API
    ["connect-src 'self'", app, isDev ? 'ws:' : null].filter(Boolean).join(' '),
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
}
