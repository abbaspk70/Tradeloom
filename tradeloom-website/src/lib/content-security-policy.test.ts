import { describe, expect, it } from 'vitest';
import { contentSecurityPolicy, newNonce } from './content-security-policy';

const directive = (policy: string, name: string) => policy.split('; ').find((part) => part.startsWith(`${name} `));

describe('contentSecurityPolicy', () => {
  it('allows only scripts with the nonce, never inline ones', () => {
    const policy = contentSecurityPolicy({ nonce: 'abc', isDev: false, app: 'https://app.example' });
    expect(directive(policy, 'script-src')).toBe("script-src 'self' 'nonce-abc' 'strict-dynamic'");
    expect(policy).not.toContain("'unsafe-inline' ");
    expect(directive(policy, 'style-src')).toBe("style-src 'self' 'nonce-abc'");
    expect(directive(policy, 'connect-src')).toBe("connect-src 'self' https://app.example");
    expect(directive(policy, 'frame-ancestors')).toBe("frame-ancestors 'none'");
  });

  it('lets the development server evaluate code and inject styles', () => {
    const policy = contentSecurityPolicy({ nonce: 'abc', isDev: true, app: 'https://app.example' });
    expect(directive(policy, 'script-src')).toContain("'unsafe-eval'");
    expect(directive(policy, 'style-src')).toBe("style-src 'self' 'unsafe-inline'");
  });
});

describe('newNonce', () => {
  it('is new each time', () => {
    expect(newNonce()).not.toBe(newNonce());
    expect(atob(newNonce())).toHaveLength(16);
  });
});
