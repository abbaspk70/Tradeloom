'use client';

import { useState } from 'react';
import { authApi, ApiError } from '@/lib/api';

/**
 * Send again for the confirm email (docs/design/onboarding.md OB1). With `email` it is one
 * button; without, it asks for the address. The answer is the same whether or not a link
 * was sent (at most one a minute).
 */
export function ResendConfirmation({ email }: { email?: string }) {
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
      setError(err instanceof ApiError ? err.message : 'An unexpected error occurred');
      setState('idle');
    }
  };

  if (state === 'sent') {
    return <p className="text-sm text-gray-700">If the address still needs confirming, a new link is on its way. Check your inbox.</p>;
  }
  return (
    <form onSubmit={send} className="flex flex-wrap items-center justify-center gap-2 text-sm">
      {!email && (
        <input
          type="email"
          required
          aria-label="Your email"
          placeholder="Your email"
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
        {state === 'sending' ? 'Sending…' : 'Send the confirm link again'}
      </button>
      {error && <p className="w-full text-red-600">{error}</p>}
    </form>
  );
}
