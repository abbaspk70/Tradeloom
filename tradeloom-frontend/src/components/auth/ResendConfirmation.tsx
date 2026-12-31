'use client';

import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { authApi, ApiError } from '@/lib/api';

/**
 * Send again for the confirm email (docs/design/onboarding.md OB1). With `email` it is one
 * button; without, it asks for the address. The answer is the same whether or not a link
 * was sent (at most one a minute).
 */
export function ResendConfirmation({ email }: { email?: string }) {
  const t = useTranslations('auth.resendConfirmation');
  const tc = useTranslations('common');
  const [address, setAddress] = useState(email ?? '');
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState('');

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setState('sending');
    try {
      await authApi.resendVerification(address);
      setState('sent');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : tc('unexpectedError'));
      setState('idle');
    }
  };

  if (state === 'sent') {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {t('sent')}
      </p>
    );
  }
  return (
    <form onSubmit={send} className="flex w-full flex-col gap-3">
      {!email && (
        <div className="grid gap-1.5">
          <Label htmlFor="resend-email">{t('yourEmail')}</Label>
          <Input id="resend-email" type="email" autoComplete="email" required value={address} onChange={(e) => setAddress(e.target.value)} />
        </div>
      )}
      <Button type="submit" variant="outline" loading={state === 'sending'}>
        {t('send')}
      </Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}
