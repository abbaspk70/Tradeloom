import { EMPTY_OPERATOR_PROFILE, OperatorProfileSchema, type OperatorProfile } from '@tradeloom/contracts';
import { API_URL } from './site';

/**
 * Our own company details (GET /company, set in the dashboard's owner area): the footer's
 * company line and links, the contact page's address. Refreshed hourly like the plans; before
 * they are set, or when the API cannot be reached, every part is empty and left out.
 */
export async function loadCompany(): Promise<OperatorProfile> {
  try {
    const response = await fetch(`${API_URL}/company`, {
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return EMPTY_OPERATOR_PROFILE;
    return OperatorProfileSchema.parse(await response.json());
  } catch {
    return EMPTY_OPERATOR_PROFILE;
  }
}

/** The footer's company line: legal name, organisation and VAT number, as Swedes write them */
export function companyLine(company: OperatorProfile): string | null {
  const parts = [
    company.legalName,
    company.orgNumber && `Org.nr ${company.orgNumber}`,
    company.vatNumber && `Momsreg.nr ${company.vatNumber}`,
  ].filter((part): part is string => !!part);
  return parts.length ? parts.join(' · ') : null;
}

/** The footer's links to our documents, the ones that are set */
export function companyLinks(company: OperatorProfile): { label: string; href: string }[] {
  const links = [
    { label: 'Villkor', href: company.termsUrl },
    { label: 'Integritetspolicy', href: company.privacyUrl },
    { label: 'Personuppgiftsbiträdesavtal', href: company.dpaUrl },
  ];
  return links.filter((link): link is { label: string; href: string } => !!link.href);
}
