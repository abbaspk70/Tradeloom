import { describe, expect, it } from 'vitest';
import { EMPTY_OPERATOR_PROFILE } from '@tradeloom/contracts';
import { companyLinks } from './company-links';

describe('companyLinks', () => {
  it('gives nothing before the company details are set', () => {
    expect(companyLinks(EMPTY_OPERATOR_PROFILE)).toEqual([]);
  });

  it('gives the set ones in order, support as an email link', () => {
    expect(
      companyLinks({
        ...EMPTY_OPERATOR_PROFILE,
        supportEmail: 'help@example.test',
        termsUrl: 'https://example.test/villkor',
      }),
    ).toEqual([
      { text: 'terms', href: 'https://example.test/villkor' },
      { text: 'support', href: 'mailto:help@example.test' },
    ]);
  });
});
