import { hashToken } from './token-hash';

describe('hashToken', () => {
  it('returns the SHA-256 hex digest the backfill migration produces', () => {
    // Same value as: encode(sha256(convert_to('3f2b8c1e-...', 'UTF8')), 'hex') in Postgres
    expect(hashToken('3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e')).toBe(
      '34e439307499c4b4ec45fcec7056b598ffdae68de0ae979e94cc7a8e86862f39',
    );
  });

  it('is 64 hex chars, which the migration uses to skip already-hashed rows', () => {
    expect(hashToken('anything')).toMatch(/^[0-9a-f]{64}$/);
  });
});
