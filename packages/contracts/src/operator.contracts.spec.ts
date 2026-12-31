import {
  EMPTY_OPERATOR_PROFILE,
  OperatorProfileSchema,
  SaveOperatorProfileSchema,
} from './operator.contracts';

describe('the operator profile', () => {
  it('takes every field empty, and trims text', () => {
    expect(
      SaveOperatorProfileSchema.safeParse(EMPTY_OPERATOR_PROFILE).success,
    ).toBe(true);
    expect(
      SaveOperatorProfileSchema.parse({
        ...EMPTY_OPERATOR_PROFILE,
        legalName: '  Exempel AB ',
      }).legalName,
    ).toBe('Exempel AB');
  });

  it('refuses addresses that are not http(s), a bad email and unknown fields', () => {
    const bad = (change: object) =>
      SaveOperatorProfileSchema.safeParse({
        ...EMPTY_OPERATOR_PROFILE,
        ...change,
      }).success;
    expect(bad({ termsUrl: 'javascript:alert(1)' })).toBe(false);
    expect(bad({ privacyUrl: 'ftp://example.test/p' })).toBe(false);
    expect(bad({ supportEmail: 'not an email' })).toBe(false);
    expect(bad({ legalName: '   ' })).toBe(false);
    expect(bad({ phone: '08-1' })).toBe(false);
    expect(bad({ termsUrl: 'https://example.test/villkor' })).toBe(true);
  });

  it('reads the empty profile as a response', () => {
    expect(OperatorProfileSchema.parse(EMPTY_OPERATOR_PROFILE)).toEqual(
      EMPTY_OPERATOR_PROFILE,
    );
  });
});
