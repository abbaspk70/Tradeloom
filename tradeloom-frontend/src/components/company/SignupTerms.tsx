'use client';

import { useTranslations } from 'use-intl';
import { useCompany } from './use-company';

const linkClass = 'font-medium text-accent-foreground underline underline-offset-2';

/** Above the signup button: the terms the new account accepts and the privacy policy, once they are set */
export function SignupTerms() {
  const t = useTranslations('company');
  const company = useCompany();
  if (!company?.termsUrl && !company?.privacyUrl) return null;
  const external = { target: '_blank', rel: 'noopener noreferrer' };
  return (
    <p className="text-xs text-muted-foreground">
      {company.termsUrl &&
        t.rich('acceptTerms', {
          terms: (chunks) => (
            <a href={company.termsUrl ?? undefined} className={linkClass} {...external}>
              {chunks}
            </a>
          ),
        })}{' '}
      {company.privacyUrl &&
        t.rich('readPrivacy', {
          privacy: (chunks) => (
            <a href={company.privacyUrl ?? undefined} className={linkClass} {...external}>
              {chunks}
            </a>
          ),
        })}
    </p>
  );
}
