'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'use-intl';
import { useLocaleTag } from '@/i18n/use-locale-tag';
import type { ChatKnowledgeSource, TenantFeature } from '@tradeloom/contracts';
import { useAuth } from '@/contexts/AuthContext';
import { chatApi } from '@/lib/api';
import type { ChatKnowledgeSummary } from '@/types';
import { Button, Card, CardHeader } from '@/components/legacy';
import { ChatQuestionsCard } from './ChatQuestionsCard';
import { ChatSharedFaqCard } from './ChatSharedFaqCard';
import { ChatSimpleServicesCard } from './ChatSimpleServicesCard';
import { ChatWebPagesCard } from './ChatWebPagesCard';

// Each kind with the plan that gives it: a shop without `catalog` writes its own services below.
// Texts: the messages chat.knowledge.sources.<source>.label and .from
const SOURCES: {
  source: ChatKnowledgeSource;
  href: string;
  shown: (features: readonly TenantFeature[]) => boolean;
}[] = [
  { source: 'service', href: '/services', shown: (f) => f.includes('catalog') },
  { source: 'chat_service', href: '/chat', shown: (f) => !f.includes('catalog') },
  { source: 'location', href: '/settings?tab=locations', shown: () => true },
  { source: 'business', href: '/settings', shown: () => true },
  { source: 'trade_in', href: '/trade-in', shown: (f) => f.includes('trade_in') },
  { source: 'faq', href: '/chat', shown: () => true },
  { source: 'service_type_faq', href: '/service-templates', shown: (f) => f.includes('catalog') },
  { source: 'trade_in_faq', href: '/trade-in?tab=pages', shown: (f) => f.includes('trade_in') },
  { source: 'web_page', href: '/chat', shown: () => true },
];

/**
 * What the bot knows (docs/design/chatbot.md § 3, § 10): its copy of the shop's data,
 * counted per kind. The copy follows every change by itself; Rebuild reads everything
 * again (after a large import, or when something looks out of date).
 */
export function ChatKnowledgeTab({ getToken, onError }: { getToken: () => string | null; onError: (message: string) => void }) {
  const t = useTranslations('chat.knowledge');
  const tc = useTranslations('common');
  const locale = useLocaleTag();
  const features = useAuth().user?.features ?? [];
  const hasCatalog = features.includes('catalog');
  const [summary, setSummary] = useState<ChatKnowledgeSummary | null>(null);
  const [reload, setReload] = useState(0);
  const [queued, setQueued] = useState(false);

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    chatApi
      .getKnowledge(token)
      .then((data) => {
        if (!cancelled) setSummary(data);
      })
      .catch((err: unknown) => {
        if (!cancelled) onError(err instanceof Error ? err.message : t('loadFailed'));
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, onError, reload, t]);

  const rebuild = () => {
    const token = getToken();
    if (!token) return;
    chatApi
      .rebuildKnowledge(token)
      .then(() => setQueued(true))
      .catch((err: unknown) => onError(err instanceof Error ? err.message : t('rebuildFailed')));
  };

  if (!summary) return <p className="text-sm text-gray-500">{tc('loading')}</p>;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader
          title={t('title')}
          description={
            hasCatalog ? t('descriptionCatalog') : t('descriptionChatOnly')
          }
          actions={
            <div className="flex items-center gap-2">
              <Button size="sm" variant="secondary" onClick={() => setReload((n) => n + 1)}>
                {t('refresh')}
              </Button>
              <Button size="sm" onClick={rebuild} disabled={queued}>
                {t('rebuild')}
              </Button>
            </div>
          }
        />
        {queued && (
          <p className="mt-4 rounded-md bg-indigo-50 px-3 py-2 text-sm text-indigo-800">
            {t('rebuildQueued')}
          </p>
        )}
        <table className="mt-4 min-w-full divide-y divide-gray-200 text-sm">
          <thead>
            <tr className="text-left text-xs uppercase text-gray-500">
              <th className="py-2 pr-4">{t('kind')}</th>
              <th className="py-2 pr-4">{t('from')}</th>
              <th className="py-2 text-right">{t('facts')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {SOURCES.filter(({ shown }) => shown(features)).map(({ source, href }) => (
              <tr key={source}>
                <td className="py-2 pr-4 font-medium text-gray-900">
                  <Link href={href} className="hover:text-indigo-700">
                    {t(`sources.${source}.label`)}
                  </Link>
                </td>
                <td className="py-2 pr-4 text-gray-600">{t(`sources.${source}.from`)}</td>
                <td className="py-2 text-right tabular-nums">{(summary.bySource[source] ?? 0).toLocaleString(locale)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td className="pt-3 pr-4 font-medium" colSpan={2}>
                {t('total')}
                {summary.updatedAt && (
                  <span className="ml-2 font-normal text-gray-500">{t('lastChange', { time: new Date(summary.updatedAt).toLocaleString(locale) })}</span>
                )}
              </td>
              <td className="pt-3 text-right font-medium tabular-nums">{summary.total.toLocaleString(locale)}</td>
            </tr>
          </tfoot>
        </table>
        {summary.total === 0 && (
          <p className="mt-4 text-sm text-gray-600">
            {t('nothingYet')}
          </p>
        )}
      </Card>
      {!hasCatalog && <ChatSimpleServicesCard getToken={getToken} onError={onError} onChanged={() => setReload((n) => n + 1)} />}
      <ChatQuestionsCard getToken={getToken} onError={onError} onChanged={() => setReload((n) => n + 1)} />
      <ChatSharedFaqCard getToken={getToken} onError={onError} />
      <ChatWebPagesCard getToken={getToken} onError={onError} onChanged={() => setReload((n) => n + 1)} />
    </div>
  );
}
