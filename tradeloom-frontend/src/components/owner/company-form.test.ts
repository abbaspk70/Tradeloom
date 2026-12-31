import { describe, expect, it } from 'vitest';
import { EMPTY_OPERATOR_PROFILE } from '@tradeloom/contracts';
import { companyForm, companyFromForm } from './company-form';

describe('the company details form', () => {
  it('shows empty values as empty fields and sends empty fields as null', () => {
    const form = companyForm({ ...EMPTY_OPERATOR_PROFILE, legalName: 'Exempel AB' });
    expect(form.legalName).toBe('Exempel AB');
    expect(form.termsUrl).toBe('');
    expect(companyFromForm({ ...form, orgNumber: '  556000-0000 ', vatNumber: '   ' })).toEqual({
      ...EMPTY_OPERATOR_PROFILE,
      legalName: 'Exempel AB',
      orgNumber: '556000-0000',
    });
  });
});
