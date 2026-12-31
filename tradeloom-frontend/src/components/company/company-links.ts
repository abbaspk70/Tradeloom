import type { OperatorProfile } from '@/types';
import type { Messages } from '@/i18n/messages';

/** One link to Tradeloom's own documents or support; its words are `company.<text>` */
export type CompanyLink = { text: keyof Messages['company']; href: string };

/** The links the company details give, in the order they are shown; none before they are set */
export function companyLinks(profile: OperatorProfile): CompanyLink[] {
  const links: (CompanyLink | null)[] = [
    profile.termsUrl ? { text: 'terms', href: profile.termsUrl } : null,
    profile.privacyUrl ? { text: 'privacy', href: profile.privacyUrl } : null,
    profile.dpaUrl ? { text: 'dpa', href: profile.dpaUrl } : null,
    profile.supportEmail ? { text: 'support', href: `mailto:${profile.supportEmail}` } : null,
  ];
  return links.filter((link): link is CompanyLink => link !== null);
}
