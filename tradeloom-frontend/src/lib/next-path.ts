/**
 * Where to go after signing in: `?next=` when it is a path on this site, else the
 * dashboard. Never another site (`//evil.example`, `/\evil.example`, `https://…`):
 * the login page must not become a way to send people elsewhere.
 */
export function safeNextPath(next: string | null | undefined, fallback = '/dashboard'): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return fallback;
  return next;
}
