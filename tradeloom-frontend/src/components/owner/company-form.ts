import type { OperatorProfile, SaveOperatorProfileData } from '@/types';

/** The company details' fields in the form's order, with their labels (the owner area is English) */
export const COMPANY_FIELDS = [
  { field: 'legalName', label: 'Legal name', help: 'The company as registered' },
  { field: 'orgNumber', label: 'Organisation number', help: '' },
  { field: 'vatNumber', label: 'VAT number', help: '' },
  { field: 'address', label: 'Postal address', help: 'One line each', multiline: true },
  { field: 'supportEmail', label: 'Support email', help: 'Shown to shops; replies to our own emails go here' },
  { field: 'websiteUrl', label: 'Website', help: 'https://…' },
  { field: 'termsUrl', label: 'Terms', help: 'Signup asks new shops to accept them' },
  { field: 'privacyUrl', label: 'Privacy policy', help: '' },
  { field: 'dpaUrl', label: 'Data processing agreement', help: '' },
] as const satisfies readonly { field: keyof OperatorProfile; label: string; help: string; multiline?: boolean }[];

export type CompanyForm = Record<keyof OperatorProfile, string>;

/** The saved details as the form's text */
export function companyForm(profile: OperatorProfile): CompanyForm {
  return Object.fromEntries(COMPANY_FIELDS.map(({ field }) => [field, profile[field] ?? ''])) as CompanyForm;
}

/** The form as the API takes it: an empty field clears its value */
export function companyFromForm(form: CompanyForm): SaveOperatorProfileData {
  return Object.fromEntries(
    COMPANY_FIELDS.map(({ field }) => [field, form[field].trim() === '' ? null : form[field].trim()]),
  ) as SaveOperatorProfileData;
}
