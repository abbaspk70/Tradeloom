'use client';

import { useEffect, useState } from 'react';
import { EMAIL_KIND_LABELS } from '@tradeloom/contracts';
import { emailApi } from '@/lib/api';
import { Button } from '@/components/ui';
import type { EmailMessage } from '@/types';

interface RequestEmailsProps {
  requestId: string;
  getToken: () => string | null;
}

// An email's kind is a plain string in the log; a kind Tradeloom no longer has shows as written
const KIND_LABELS: Record<string, string> = EMAIL_KIND_LABELS;

const message = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);
const formatTime = (iso: string) => new Date(iso).toLocaleString('sv-SE');
const WAITING_RELOAD_MS = 4000;

function StatusLine({ email }: { email: EmailMessage }) {
  if (email.status === 'sent' && email.sentAt) {
    return <span className="text-green-700">Sent {formatTime(email.sentAt)}</span>;
  }
  if (email.status === 'failed') {
    return <span className="text-red-600">Not sent: {email.error ?? 'unknown error'}</span>;
  }
  return (
    <span className="text-amber-700">
      Waiting to be sent{email.error && <> (last attempt: {email.error}; it is tried again)</>}
    </span>
  );
}

/** The emails sent about one request, from notification-service; a failed one can be sent again. */
export function RequestEmails({ requestId, getToken }: RequestEmailsProps) {
  const [emails, setEmails] = useState<EmailMessage[]>([]);
  const [reload, setReload] = useState(0);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState<string | null>(null);
  const requestKey = `${requestId}:${reload}`;

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    emailApi
      .getFor(token, { resourceType: 'trade_in_request', resourceId: requestId })
      .then((loaded) => {
        if (cancelled) return;
        setEmails(loaded);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(message(err, 'Failed to load the emails'));
      })
      .finally(() => {
        if (!cancelled) setLoadedKey(requestKey);
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, requestId, requestKey]);

  // While an email waits (just queued, or between retries) the list looks again shortly
  const waiting = loadedKey === requestKey && emails.some((email) => email.status === 'queued');
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setReload((n) => n + 1), WAITING_RELOAD_MS);
    return () => clearTimeout(timer);
  }, [waiting, requestKey]);

  const retry = (id: string) => {
    const token = getToken();
    if (!token) return;
    setRetrying(id);
    emailApi
      .retry(token, id)
      .then(() => setReload((n) => n + 1))
      .catch((err: unknown) => setError(message(err, 'Failed to send the email again')))
      .finally(() => setRetrying(null));
  };

  return (
    <section className="space-y-2">
      <h3 className="font-medium text-gray-900">Emails</h3>
      {loadedKey !== requestKey && emails.length === 0 ? (
        <p className="text-gray-500">Loading…</p>
      ) : emails.length === 0 ? (
        <p className="text-gray-500">No emails sent for this request.</p>
      ) : (
        <ul className="space-y-1">
          {emails.map((email) => (
            <li key={email.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="font-medium">{KIND_LABELS[email.kind] ?? email.kind}</span>
              <StatusLine email={email} />
              {email.status === 'failed' && (
                <Button variant="secondary" onClick={() => retry(email.id)} disabled={retrying !== null}>
                  {retrying === email.id ? 'Sending…' : 'Send again'}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {error && <p className="text-red-600">{error}</p>}
    </section>
  );
}
