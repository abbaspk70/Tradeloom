import { describe, expect, it } from 'vitest';
import { safeNextPath } from './next-path';

describe('safeNextPath', () => {
  it('keeps a path on this site, with its query', () => {
    expect(safeNextPath('/connect-claude?client_id=a&state=b')).toBe('/connect-claude?client_id=a&state=b');
  });

  it('falls back for nothing, another site or a protocol-relative address', () => {
    for (const next of [null, undefined, '', 'https://evil.example', '//evil.example', '/\\evil.example', 'dashboard']) {
      expect(safeNextPath(next)).toBe('/dashboard');
    }
  });
});
