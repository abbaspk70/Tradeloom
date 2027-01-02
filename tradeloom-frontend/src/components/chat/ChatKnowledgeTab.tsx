'use client';

import type { ChatKnowledgeSource, TenantFeature } from '@tradeloom/contracts';
import { RefreshCw } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { useAuth } from '@/contexts/AuthContext';
import { useLocaleTag } from '@/i18n/use-locale-tag';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { toast } from '@/components/ui/toast';
import { LoadFailed } from '@/components/ui/load-failed';
import { ChatPriceListCard } from './ChatPriceListCard';
import { ChatQuestionsCard } from './ChatQuestionsCard';
import { ChatSharedFaqCard } from './ChatSharedFaqCard';
import { ChatSimpleServicesCard } from './ChatSimpleServicesCard';
import { ChatWebPagesCard } from './ChatWebPagesCard';
import { useChatKnowledge, useRebuildKnowledge } from './use-chat';

// Each kind with the plan that gives it: a shop without `catalog` writes its own services below.
// Texts: the messages chat.knowledge.sources.<source>.label and .from; `card` is a card on this tab
const SOURCES: {
  source: ChatKnowledgeSource;
  href: string;
  shown: (features: readonly TenantFeature[]) => boolean;
}[] = [
  { source: 'service', href: '/services', shown: (f) => f.includes('catalog') },
  { source: 'chat_service', href: '#chat-services', shown: (f) => !f.includes('catalog') },
  { source: 'location', href: '/settings?tab=locations', shown: () => true },
  { source: 'business', href: '/settings', shown: () => true },
  { source: 'trade_in', href: '/trade-in', shown: (f) => f.includes('trade_in') },
  { source: 'faq', href: '#chat-questions', shown: () => true },
  { source: 'service_type_faq', href: '/service-templates', shown: (f) => f.includes('catalog') },
  { source: 'trade_in_faq', href: '/trade-in?tab=pages', shown: (f) => f.includes('trade_in') },
  { source: 'web_page', href: '#chat-web-pages', shown: () => true },
];

/**
 * What the bot knows (docs/design/chatbot.md § 3, § 10): its copy of the shop's data, counted
 * per kind, and below it what the shop writes for the bot itself. The copy follows every
 * change by itself; Rebuild reads everything again (after a large import, or when something
 * looks out of date).
 */
export function ChatKnowledgeTab() {
  const features = useAuth().user?.features ?? [];
  const hasCatalog = features.includes('catalog');
  return (
    <div className="flex flex-col gap-6">
      <KnowledgeSummary features={features} />
      {!hasCatalog && <ChatPriceListCard />}
      {!hasCatalog && <ChatSimpleServicesCard />}
      <ChatQuestionsCard />
      <ChatSharedFaqCard features={features} />
      <ChatWebPagesCard />
    </div>
  );
}

function KnowledgeSummary({ features }: { features: readonly TenantFeature[] }) {
  const t = useTranslations('chat.knowledge');
  const locale = useLocaleTag();
  const knowledge = useChatKnowledge();
  const rebuild = useRebuildKnowledge();
  const [queued, setQueued] = useState(false);

  if (knowledge.isError && !knowledge.data) return <LoadFailed message={t('loadFailed')} onRetry={() => void knowledge.refetch()} />;
  if (!knowledge.data) return <Skeleton className="h-96" aria-hidden="true" />;
  const summary = knowledge.data;

  const startRebuild = () =>
    rebuild.mutate(undefined, {
      onSuccess: () => {
        setQueued(true);
        toast.success(t('rebuildStarted'));
      },
      onError: (error) => toast.error(error instanceof Error ? error.message : t('rebuildFailed')),
    });

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('title')}</CardTitle>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" loading={knowledge.isFetching} onClick={() => void knowledge.refetch()}>
            {!knowledge.isFetching && <RefreshCw aria-hidden="true" />}
            {t('refresh')}
          </Button>
          <Button size="sm" onClick={startRebuild} loading={rebuild.isPending} disabled={queued}>
            {t('rebuild')}
          </Button>
        </div>
        <CardDescription>{features.includes('catalog') ? t('descriptionCatalog') : t('descriptionChatOnly')}</CardDescription>
      </CardHeader>
      {queued && (
        <p role="status" className="rounded-lg bg-accent px-3 py-2 text-sm text-accent-foreground">
          {t('rebuildQueued')}
        </p>
      )}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t('kind')}</TableHead>
            <TableHead className="hidden sm:table-cell">{t('from')}</TableHead>
            <TableHead className="text-right">{t('facts')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {SOURCES.filter(({ shown }) => shown(features)).map(({ source, href }) => (
            <TableRow key={source}>
              <TableCell>
                <Link href={href} className="font-medium text-foreground underline-offset-4 hover:underline">
                  {t(`sources.${source}.label`)}
                </Link>
                <p className="text-xs text-muted-foreground sm:hidden">{t(`sources.${source}.from`)}</p>
              </TableCell>
              <TableCell className="hidden whitespace-normal text-muted-foreground sm:table-cell">{t(`sources.${source}.from`)}</TableCell>
              <TableCell className="text-right tabular-nums">{(summary.bySource[source] ?? 0).toLocaleString(locale)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TableFooter>
          <TableRow>
            <TableCell colSpan={2} className="font-medium">
              {t('total')}
              {summary.updatedAt && (
                <span className="ml-2 font-normal text-muted-foreground">{t('lastChange', { time: new Date(summary.updatedAt).toLocaleString(locale) })}</span>
              )}
            </TableCell>
            <TableCell className="text-right font-medium tabular-nums">{summary.total.toLocaleString(locale)}</TableCell>
          </TableRow>
        </TableFooter>
      </Table>
      {summary.total === 0 && <p className="text-sm text-muted-foreground">{t('nothingYet')}</p>}
    </Card>
  );
}
