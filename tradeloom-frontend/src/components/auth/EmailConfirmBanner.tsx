'use client';

import { useAuth } from '@/contexts/AuthContext';
import { ResendConfirmation } from './ResendConfirmation';

/** The dashboard's reminder while the signed-in person's email is unconfirmed (onboarding.md OB1) */
export function EmailConfirmBanner() {
  const { user } = useAuth();
  if (!user || user.emailVerifiedAt) return null;
  return (
    <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 flex flex-wrap items-center justify-between gap-3">
      <p>
        Please confirm your email address: we sent a link to <span className="font-medium">{user.email}</span>.
      </p>
      <ResendConfirmation email={user.email} />
    </div>
  );
}
