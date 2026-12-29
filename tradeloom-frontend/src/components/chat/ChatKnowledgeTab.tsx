'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { ChatKnowledgeSource, TenantFeature } from '@tradeloom/contracts';
import { useAuth } from '@/contexts/AuthContext';
import { chatApi } from '@/lib/api';
import type { ChatKnowledgeSummary } from '@/types';
import { Button, Card, CardHeader } from '@/components/ui';
import { ChatQuestionsCard } from './ChatQuestionsCard';
import { ChatSharedFaqCard } from './ChatSharedFaqCard';
import { ChatSimpleServicesCard } from './ChatSimpleServicesCard';
import { ChatWebPagesCard } from './ChatWebPagesCard';

// Each kind with the plan that gives it: a shop without `catalog` writes its own services below
const SOURCES: {
  source: ChatKnowledgeSource;
  label: string;
  from: string;
  href: string;
  shown: (features: readonly TenantFeature[]) => boolean;
}[] = [
  { source: 'service', label: 'Services', from: 'Offered services with their prices and times', href: '/services', shown: (f) => f.includes('catalog') },
  { source: 'chat_service', label: 'Your services and prices', from: 'Written below', href: '/chat', shown: (f) => !f.includes('catalog') },
  { source: 'location', label: 'Locations', from: 'Active locations with addresses and opening hours', href: '/settings?tab=locations', shown: () => true },
  { source: 'business', label: 'Business', from: 'Your business profile: contacts and currency', href: '/settings', shown: () => true },
  { source: 'trade_in', label: 'Trade-in prices', from: 'What you pay for a device, as “up to”', href: '/trade-in', shown: (f) => f.includes('trade_in') },
  { source: 'faq', label: 'Your questions and answers', from: 'Written below', href: '/chat', shown: () => true },
  {
    source: 'service_type_faq',
    label: 'Service types’ questions and answers',
    from: 'The FAQ of active service types (entries about one service’s price or time are left out)',
    href: '/service-templates',
    shown: (f) => f.includes('catalog'),
  },
  {
    source: 'trade_in_faq',
    label: 'Trade-in questions and answers',
    from: 'The trade-in pages’ shared FAQ (entries about one device’s price are left out)',
    href: '/trade-in?tab=pages',
    shown: (f) => f.includes('trade_in'),
  },
  { source: 'web_page', label: 'Your web pages', from: 'Read from your website (below)', href: '/chat', shown: () => true },
];

/**
 * What the bot knows (docs/design/chatbot.md § 3, § 10): its copy of the shop's data,
 * counted per kind. The copy follows every change by itself; Rebuild reads everything
 * again (after a large import, or when something looks out of date).
 */
export function ChatKnowledgeTab({ getToken, onError }: { getToken: () => string | null; onError: (message: string) => void }) {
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
        if (!cancelled) onError(err instanceof Error ? err.message : 'What the bot knows could not be loaded');
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, onError, reload]);

  const rebuild = () => {
    const token = getToken();
    if (!token) return;
    chatApi
      .rebuildKnowledge(token)
      .then(() => setQueued(true))
      .catch((err: unknown) => onError(err instanceof Error ? err.message : 'The rebuild could not be started'));
  };

  if (!summary) return <p className="text-sm text-gray-500">Loading…</p>;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader
          title="What the bot knows"
          description={
            hasCatalog
              ? 'The bot answers only from these facts, copied from your data in Tradeloom. A change to a service, location or price reaches the bot within seconds.'
              : 'The bot answers only from these facts: your services, questions and web pages below, and your business profile and locations under Settings. A change reaches the bot within seconds.'
          }
          actions={
            <div className="flex items-center gap-2">
              <Button size="sm" variant="secondary" onClick={() => setReload((n) => n + 1)}>
                Refresh
              </Button>
              <Button size="sm" onClick={rebuild} disabled={queued}>
                Rebuild
              </Button>
            </div>
          }
        />
        {queued && (
          <p className="mt-4 rounded-md bg-indigo-50 px-3 py-2 text-sm text-indigo-800">
            The rebuild runs in a few seconds; Refresh shows the new counts.
          </p>
        )}
        <table className="mt-4 min-w-full divide-y divide-gray-200 text-sm">
          <thead>
            <tr className="text-left text-xs uppercase text-gray-500">
              <th className="py-2 pr-4">Kind</th>
              <th className="py-2 pr-4">From</th>
              <th className="py-2 text-right">Facts</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {SOURCES.filter(({ shown }) => shown(features)).map(({ source, label, from, href }) => (
              <tr key={source}>
                <td className="py-2 pr-4 font-medium text-gray-900">
                  <Link href={href} className="hover:text-indigo-700">
                    {label}
                  </Link>
                </td>
                <td className="py-2 pr-4 text-gray-600">{from}</td>
                <td className="py-2 text-right tabular-nums">{(summary.bySource[source] ?? 0).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td className="pt-3 pr-4 font-medium" colSpan={2}>
                Total
                {summary.updatedAt && (
                  <span className="ml-2 font-normal text-gray-500">last change {new Date(summary.updatedAt).toLocaleString()}</span>
                )}
              </td>
              <td className="pt-3 text-right font-medium tabular-nums">{summary.total.toLocaleString()}</td>
            </tr>
          </tfoot>
        </table>
        {summary.total === 0 && (
          <p className="mt-4 text-sm text-gray-600">
            Nothing yet: the copy is made when the chat is switched on (Settings), or with Rebuild.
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
