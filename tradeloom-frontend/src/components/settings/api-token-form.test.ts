import { describe, expect, it } from 'vitest';
import { NEW_TOKEN_FORM, tokenFormSchema, tokenState } from './api-token-form';

const fieldsWithIssues = (form: typeof NEW_TOKEN_FORM) => {
  const checked = tokenFormSchema.safeParse(form);
  return checked.success ? [] : [...new Set(checked.error.issues.map((issue) => issue.path.join('.')))];
};

describe('tokenState', () => {
  const now = new Date('2026-12-31T12:00:00Z');
  it('is active until it runs out', () => {
    expect(tokenState({ revokedAt: null, expiresAt: '2027-01-01T00:00:00Z' }, now)).toBe('active');
    expect(tokenState({ revokedAt: null, expiresAt: '2026-12-31T12:00:00Z' }, now)).toBe('expired');
  });
  it('says revoked even when it has also run out', () => {
    expect(tokenState({ revokedAt: '2026-12-01T00:00:00Z', expiresAt: '2026-12-02T00:00:00Z' }, now)).toBe('revoked');
  });
});

describe('tokenFormSchema', () => {
  it('takes a named token with a scope and days within the limit', () => {
    expect(fieldsWithIssues({ ...NEW_TOKEN_FORM, name: 'Laptop' })).toEqual([]);
  });
  it('puts each problem on its field', () => {
    expect(fieldsWithIssues({ name: ' ', scopes: [], expiresInDays: '91' })).toEqual(['name', 'scopes', 'expiresInDays']);
    expect(fieldsWithIssues({ ...NEW_TOKEN_FORM, name: 'Laptop', expiresInDays: '' })).toEqual(['expiresInDays']);
  });
  it('refuses prices without services', () => {
    expect(fieldsWithIssues({ ...NEW_TOKEN_FORM, name: 'Laptop', scopes: ['prices:draft'] })).toEqual(['scopes']);
  });
});
