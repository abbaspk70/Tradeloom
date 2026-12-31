'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'use-intl';
import { emailApi } from '@/lib/api';
import { Button } from '@/components/legacy';
import type { EmailMessage } from '@/types';
import { useLocaleTag } from '@/i18n/use-locale-tag';
import { SHOP_TIME_ZONE } from '@/lib/shop-time';

interface RequestEmailsProps {
  requestId: string;
  getToken: () => string | null;
}

const message = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);
const WAITING_RELOAD_MS = 4000;

function StatusLine({ email }: { email: EmailMessage }) {
  const t = useTranslations('tradeIn.emails');
  const localeTag = useLocaleTag();
  if (email.status === 'sent' && email.sentAt) {
    return (
      <span className="text-green-700">
        {t('sent', { time: new Date(email.sentAt).toLocaleString(localeTag, { timeZone: SHOP_TIME_ZONE }) })}
      </span>
    );
  }
  if (email.status === 'failed') {
    return <span className="text-red-600">{t('notSent', { error: email.error ?? t('unknownError') })}</span>;
  }
  return (
    <span className="text-amber-700">
      {t('waiting')}
      {email.error && <> {t('lastAttempt', { error: email.error })}</>}
    </span>
  );
}

/** The emails sent about one request, from notification-service; a failed one can be sent again. */
export function RequestEmails({ requestId, getToken }: RequestEmailsProps) {
  const t = useTranslations('tradeIn.emails');
  const tc = useTranslations('common');
  // An email's kind is a plain string in the log; a kind Tradeloom no longer has shows as written
  const tk = useTranslations('settings.emails.kinds');
  const kindLabel = (kind: string) => (tk.has(kind as never) ? tk(kind as never) : kind);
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
        if (!cancelled) setError(message(err, t('loadFailed')));
      })
      .finally(() => {
        if (!cancelled) setLoadedKey(requestKey);
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, requestId, requestKey, t]);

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
      .catch((err: unknown) => setError(message(err, t('retryFailed'))))
      .finally(() => setRetrying(null));
  };

  return (
    <section className="space-y-2">
      <h3 className="font-medium text-gray-900">{t('title')}</h3>
      {loadedKey !== requestKey && emails.length === 0 ? (
        <p className="text-gray-500">{tc('loading')}</p>
      ) : emails.length === 0 ? (
        <p className="text-gray-500">{t('none')}</p>
      ) : (
        <ul className="space-y-1">
          {emails.map((email) => (
            <li key={email.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="font-medium">{kindLabel(email.kind)}</span>
              <StatusLine email={email} />
              {email.status === 'failed' && (
                <Button variant="secondary" onClick={() => retry(email.id)} disabled={retrying !== null}>
                  {retrying === email.id ? t('sending') : t('sendAgain')}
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
