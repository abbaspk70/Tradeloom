import { describe, expect, it } from 'vitest';
import { apiOrigin, contentSecurityPolicy, newNonce } from './content-security-policy';

describe('contentSecurityPolicy', () => {
  it('allows only scripts with the nonce in production, no inline script', () => {
    const policy = contentSecurityPolicy({ nonce: 'abc123', isDev: false, api: null });
    const scripts = policy.split('; ').find((directive) => directive.startsWith('script-src'));
    expect(scripts).toBe("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    expect(policy).toContain("style-src 'self' 'nonce-abc123'; style-src-attr 'unsafe-inline';");
    expect(policy).not.toContain("style-src 'self' 'unsafe-inline'");
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).toContain("connect-src 'self' https://api.cloudinary.com;");
  });

  it('lets the development server evaluate code and reach the API on its own port', () => {
    const policy = contentSecurityPolicy({ nonce: 'n', isDev: true, api: 'http://127.0.0.1:4900' });
    expect(policy).toContain("'strict-dynamic' 'unsafe-eval'");
    expect(policy).toContain("style-src 'self' 'unsafe-inline';");
    expect(policy).toContain("connect-src 'self' https://api.cloudinary.com http://127.0.0.1:4900 ws:");
  });
});

describe('apiOrigin', () => {
  it('is null for the same-origin /api of the server', () => {
    expect(apiOrigin('/api')).toBeNull();
  });

  it('is the origin of an API on another address, or of the default', () => {
    expect(apiOrigin('http://127.0.0.1:4900/api')).toBe('http://127.0.0.1:4900');
    expect(apiOrigin(undefined)).toBe('http://localhost:4000');
  });
});

describe('newNonce', () => {
  it('is new for every response and fits a CSP source', () => {
    const first = newNonce();
    expect(first).not.toBe(newNonce());
    expect(first).toMatch(/^[A-Za-z0-9+/]{22}==$/);
  });
});
