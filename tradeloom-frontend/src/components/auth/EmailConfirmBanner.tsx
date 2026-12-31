'use client';

import { MailWarning } from 'lucide-react';
import { useTranslations } from 'use-intl';
import { useAuth } from '@/contexts/AuthContext';
import { ResendConfirmation } from './ResendConfirmation';

/** The dashboard's reminder while the signed-in person's email is unconfirmed (onboarding.md OB1) */
export function EmailConfirmBanner() {
  const t = useTranslations('auth.confirmBanner');
  const { user } = useAuth();
  if (!user || user.emailVerifiedAt) return null;
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 font-sans text-sm sm:flex-row sm:items-center sm:justify-between">
      <p className="flex items-start gap-2">
        <MailWarning className="mt-0.5 size-4 shrink-0 text-attention" aria-hidden="true" />
        <span>{t.rich('text', { email: user.email, strong: (chunks) => <span className="font-medium">{chunks}</span> })}</span>
      </p>
      <div className="sm:w-auto">
        <ResendConfirmation email={user.email} />
      </div>
    </div>
  );
}
