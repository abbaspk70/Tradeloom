'use client';

import { useState } from 'react';
import { useTranslations } from 'use-intl';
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
    return <p className="text-sm text-gray-700">{t('sent')}</p>;
  }
  return (
    <form onSubmit={send} className="flex flex-wrap items-center justify-center gap-2 text-sm">
      {!email && (
        <input
          type="email"
          required
          aria-label={t('yourEmail')}
          placeholder={t('yourEmail')}
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          className="px-3 py-1.5 border border-gray-300 rounded-md"
        />
      )}
      <button
        type="submit"
        disabled={state === 'sending'}
        className="px-3 py-1.5 rounded-md border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 disabled:opacity-50"
      >
        {state === 'sending' ? tc('sending') : t('send')}
      </button>
      {error && <p className="w-full text-red-600">{error}</p>}
    </form>
  );
}
