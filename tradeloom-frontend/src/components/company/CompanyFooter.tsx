'use client';

import { useTranslations } from 'use-intl';
import { companyLinks } from './company-links';
import { useCompany } from './use-company';

/**
 * Tradeloom's company line (legal name, organisation and VAT number) and its links (terms,
 * privacy, processing agreement, support): under the sign-in pages and in the menu's foot.
 * Each part shows only once it is set in the owner area; before that, nothing.
 */
export function CompanyFooter({ tone }: { tone: 'light' | 'theme' }) {
  const t = useTranslations('company');
  const company = useCompany();
  if (!company) return null;
  const facts = [
    company.legalName,
    company.orgNumber && t('orgNumber', { number: company.orgNumber }),
    company.vatNumber && t('vatNumber', { number: company.vatNumber }),
  ].filter((fact): fact is string => !!fact);
  const links = companyLinks(company);
  if (!facts.length && !links.length) return null;
  // light: the sign-in pages (not moved yet); theme: the frame's foot, in the theme's colours
  const muted = tone === 'theme' ? 'text-muted-foreground' : 'text-gray-500';
  const link = tone === 'theme' ? 'text-muted-foreground hover:text-foreground underline' : 'text-gray-600 hover:text-gray-900 underline';
  return (
    <div className={`space-y-1 text-xs ${muted}`}>
      {facts.length > 0 && <p>{facts.join(' · ')}</p>}
      {links.length > 0 && (
        <nav aria-label={t('links')} className="flex flex-wrap gap-x-3 gap-y-1">
          {links.map(({ text, href }) => (
            <a key={text} href={href} className={link} {...(href.startsWith('mailto:') ? {} : { target: '_blank', rel: 'noopener noreferrer' })}>
              {t(text)}
            </a>
          ))}
        </nav>
      )}
    </div>
  );
}
