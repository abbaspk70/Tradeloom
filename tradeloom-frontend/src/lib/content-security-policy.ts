// The pages' Content-Security-Policy (root CLAUDE.md → Standard Practice → Security headers),
// sent by src/proxy.ts with a new nonce per request. A new host a page loads from goes
// into this policy in the same change.

/** The API's origin when it is on another address (development); null on the server, where it is /api on the same one. */
export function apiOrigin(apiUrl: string | undefined): string | null {
  // The same fallback as src/lib/api/client.ts
  const url = apiUrl || 'http://localhost:4000/api';
  if (url.startsWith('/')) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

/** A random nonce for one response (128 bits, base64). */
export function newNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes));
}

export function contentSecurityPolicy({ nonce, isDev, api }: { nonce: string; isDev: boolean; api: string | null }): string {
  return [
    "default-src 'self'",
    // Only scripts carrying this response's nonce (Next.js adds it to its own) and what they
    // load ('strict-dynamic'); no inline script from data. The development server also evaluates code.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ''}`,
    // Style elements only with the nonce (the editor's, the preview widget's), so HTML from data
    // cannot bring a stylesheet; style attributes (React's style={…}) cannot carry one and stay
    // allowed. The development server injects its style elements without the nonce.
    ...(isDev
      ? ["style-src 'self' 'unsafe-inline'"]
      : [`style-src 'self' 'nonce-${nonce}'`, "style-src-attr 'unsafe-inline'"]),
    // Images come from the shop's data: Cloudinary, the store's CDN, any address in a page
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    // Files upload straight to Cloudinary (signed direct upload, docs/design/images.md)
    ["connect-src 'self' https://api.cloudinary.com", api, isDev ? 'ws:' : null].filter(Boolean).join(' '),
    "frame-src 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
}
