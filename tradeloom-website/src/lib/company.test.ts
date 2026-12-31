import { describe, expect, it } from 'vitest';
import { EMPTY_OPERATOR_PROFILE } from '@tradeloom/contracts';
import { companyLine, companyLinks } from './company';

describe('the company details on the website', () => {
  it('shows nothing before they are set', () => {
    expect(companyLine(EMPTY_OPERATOR_PROFILE)).toBeNull();
    expect(companyLinks(EMPTY_OPERATOR_PROFILE)).toEqual([]);
  });

  it('shows the parts that are set', () => {
    const company = { ...EMPTY_OPERATOR_PROFILE, legalName: 'Exempel AB', orgNumber: '556000-0000', privacyUrl: 'https://example.test/p' };
    expect(companyLine(company)).toBe('Exempel AB · Org.nr 556000-0000');
    expect(companyLinks(company)).toEqual([{ label: 'Integritetspolicy', href: 'https://example.test/p' }]);
  });
});
