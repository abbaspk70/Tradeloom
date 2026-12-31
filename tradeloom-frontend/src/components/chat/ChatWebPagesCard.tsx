'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { MAX_CHAT_WEB_PAGES } from '@tradeloom/contracts';
import { useLocaleTag } from '@/i18n/use-locale-tag';
import { chatApi } from '@/lib/api';
import type { ChatWebPage, ChatWebPagesAdded } from '@/types';
import { Button, Card, CardHeader } from '@/components/legacy';
import { pageAddresses, pageStatus } from './chat-web-page';

const inputClass =
  'mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500';
// How often the list is read again while a page waits to be read
const POLL_MS = 3000;

type Outcome = Pick<ChatWebPagesAdded, 'added' | 'skipped' | 'moreSkipped'>;

/**
 * Pages of the shop's own website the bot reads (docs/design/chatbot.md § 2): added by
 * address or from the sitemap, read at once and again every week; a page can be unticked.
 */
export function ChatWebPagesCard({
  getToken,
  onError,
  onChanged,
}: {
  getToken: () => string | null;
  onError: (message: string) => void;
  onChanged: () => void;
}) {
  const t = useTranslations('chat.webPages');
  const tc = useTranslations('common');
  const locale = useLocaleTag();
  const statusText = (page: ChatWebPage) => {
    const status = pageStatus(page);
    switch (status.key) {
      case 'waiting':
        return t('status.waiting');
      case 'failed':
      case 'failedKept':
        return t(`status.${status.key}`, { error: status.error ?? t('status.unknownReason') });
      case 'read':
        return t('status.read', {
          parts: status.parts,
          date: new Date(status.readAt).toLocaleDateString(locale, { day: 'numeric', month: 'short' }),
        });
      case 'parts':
        return t('status.parts', { parts: status.parts });
    }
  };
  const [pages, setPages] = useState<ChatWebPage[] | null>(null);
  const [reload, setReload] = useState(0);
  const [addresses, setAddresses] = useState('');
  const [sitemap, setSitemap] = useState('');
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // The summary above counts the facts: told when a waiting page has been read
  const changed = useRef(onChanged);
  const hadWaiting = useRef(false);
  useEffect(() => {
    changed.current = onChanged;
  }, [onChanged]);

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    chatApi
      .getWebPages(token)
      .then((list) => {
        if (cancelled) return;
        setPages(list);
        const waiting = list.some((page) => page.status === 'waiting');
        if (hadWaiting.current && !waiting) changed.current();
        hadWaiting.current = waiting;
        if (waiting) timer = setTimeout(() => setReload((n) => n + 1), POLL_MS);
      })
      .catch((err: unknown) => {
        if (!cancelled) onError(err instanceof Error ? err.message : t('loadFailed'));
      });
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [getToken, onError, reload, t]);

  const run = <T,>(name: string, action: (token: string) => Promise<T>, failure: string, after?: (result: T) => void) => {
    const token = getToken();
    if (!token) return;
    setBusy(name);
    action(token)
      .then((result) => {
        after?.(result);
        setReload((n) => n + 1);
        onChanged();
      })
      .catch((err: unknown) => onError(err instanceof Error ? err.message : failure))
      .finally(() => setBusy(null));
  };

  const addAddresses = () => {
    const { urls, invalid } = pageAddresses(addresses);
    const notHttps = invalid.map((url) => ({ url, reason: t('notHttps') }));
    if (urls.length === 0) {
      setOutcome({ added: 0, skipped: notHttps, moreSkipped: 0 });
      return;
    }
    run(
      'add',
      (token) => chatApi.addWebPages(token, urls),
      t('addFailed'),
      (result: ChatWebPagesAdded) => {
        setOutcome({ ...result, skipped: [...notHttps, ...result.skipped] });
        setAddresses('');
      },
    );
  };

  const readSitemap = () => {
    const { urls } = pageAddresses(sitemap);
    if (urls.length !== 1) {
      setOutcome({ added: 0, skipped: [{ url: sitemap.trim(), reason: t('notHttps') }], moreSkipped: 0 });
      return;
    }
    run('sitemap', (token) => chatApi.addSitemap(token, urls[0]), t('sitemapFailed'), (result) => {
      setOutcome(result);
      setSitemap('');
    });
  };

  const full = (pages?.length ?? 0) >= MAX_CHAT_WEB_PAGES;

  return (
    <Card>
      <CardHeader
        title={t('title')}
        description={t('description')}
      />
      <p className="mt-2 text-xs text-gray-500">
        {t('onlyAllowed', { max: MAX_CHAT_WEB_PAGES })}
      </p>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div>
          <label className="block">
            <span className="text-sm font-medium text-gray-700">{t('addresses')}</span>
            <textarea
            className={inputClass}
            rows={3}
            value={addresses}
            placeholder={'https://www.example.se/frakt\nhttps://www.example.se/om-oss'}
            onChange={(e) => setAddresses(e.target.value)}
            />
          </label>
          <span className="mt-1 block text-xs text-gray-500">{t('onePerLine')}</span>
          <Button size="sm" className="mt-2" disabled={busy !== null || full || !addresses.trim()} onClick={addAddresses}>
            {busy === 'add' ? t('adding') : t('add')}
          </Button>
        </div>
        <div>
          <label className="block">
            <span className="text-sm font-medium text-gray-700">{t('sitemap')}</span>
            <input
            className={inputClass}
            value={sitemap}
            placeholder="https://www.example.se/sitemap.xml"
            onChange={(e) => setSitemap(e.target.value)}
            />
          </label>
          <span className="mt-1 block text-xs text-gray-500">{t('sitemapHint')}</span>
          <Button size="sm" className="mt-2" disabled={busy !== null || full || !sitemap.trim()} onClick={readSitemap}>
            {busy === 'sitemap' ? t('readingSitemap') : t('addFromSitemap')}
          </Button>
        </div>
      </div>

      {outcome && (
        <div className="mt-4 rounded-md bg-gray-50 p-3 text-sm text-gray-700" role="status">
          <p>{t('added', { count: outcome.added })}</p>
          {outcome.skipped.length > 0 && (
            <ul className="mt-1 list-disc pl-5 text-gray-600">
              {outcome.skipped.map((item) => (
                <li key={`${item.url}-${item.reason}`}>
                  <span className="break-all">{item.url}</span>:{' '}
                  {item.code ? t(`skip.${item.code}`, { max: MAX_CHAT_WEB_PAGES }) : item.reason}
                </li>
              ))}
              {outcome.moreSkipped > 0 && <li>{t('moreLeftOut', { count: outcome.moreSkipped })}</li>}
            </ul>
          )}
        </div>
      )}

      {!pages ? (
        <p className="mt-4 text-sm text-gray-500">{tc('loading')}</p>
      ) : pages.length === 0 ? (
        <p className="mt-4 text-sm text-gray-500">{t('none')}</p>
      ) : (
        <table className="mt-4 min-w-full divide-y divide-gray-200 text-sm">
          <thead>
            <tr className="text-left text-xs uppercase text-gray-500">
              <th className="py-2 pr-2">{t('read')}</th>
              <th className="py-2 pr-4">{t('page')}</th>
              <th className="py-2 pr-4">{t('state')}</th>
              <th className="py-2"><span className="sr-only">{t('actions')}</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {pages.map((page) => (
              <tr key={page.id} className={page.included ? '' : 'text-gray-500'}>
                <td className="py-2 pr-2 align-top">
                  <input
                    type="checkbox"
                    aria-label={t('botReads', { url: page.url })}
                    checked={page.included}
                    disabled={busy !== null}
                    onChange={(e) =>
                      run(`tick-${page.id}`, (token) => chatApi.setWebPageIncluded(token, page.id, e.target.checked), t('changeFailed'))
                    }
                    className="h-4 w-4 rounded border-gray-300 text-indigo-600"
                  />
                </td>
                <td className="py-2 pr-4 align-top">
                  {page.title && <p className={`font-medium ${page.included ? 'text-gray-900' : ''}`}>{page.title}</p>}
                  <a href={page.url} target="_blank" rel="noopener noreferrer" className="break-all text-xs text-indigo-700 hover:underline">
                    {page.url}
                  </a>
                </td>
                <td className={`py-2 pr-4 align-top ${page.status === 'failed' ? 'text-red-700' : 'text-gray-600'}`}>
                  {page.included ? statusText(page) : t('notIncluded')}
                </td>
                <td className="py-2 align-top">
                  <div className="flex justify-end gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busy !== null || page.status === 'waiting' || !page.included}
                      onClick={() => run(`read-${page.id}`, (token) => chatApi.readWebPage(token, page.id), t('readFailed'))}
                    >
                      {t('readAgain')}
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      disabled={busy !== null}
                      onClick={() => {
                        if (confirm(t('confirmRemove', { url: page.url }))) {
                          run(`remove-${page.id}`, (token) => chatApi.deleteWebPage(token, page.id), t('removeFailed'));
                        }
                      }}
                    >
                      {t('remove')}
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}
