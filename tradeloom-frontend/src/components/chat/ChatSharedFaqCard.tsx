'use client';

import type { TenantFeature } from '@tradeloom/contracts';
import Link from 'next/link';
import { useTranslations } from 'use-intl';
import { Badge } from '@/components/ui/badge';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/cn';
import { LoadFailed } from '@/components/ui/load-failed';
import { placeholderList, type SharedFaqRow } from './chat-shared-faq';
import { useSharedFaqSources } from './use-chat';

/**
 * The service types' and trade-in pages' FAQ entries, each marked as used by the bot or
 * left out with the placeholders that leave it out (the bot's own rule, chatFaqLeftOutBy),
 * so a shop sees which of them the chat answers from (docs/design/chatbot.md § 10)
 */
export function ChatSharedFaqCard({ features }: { features: readonly TenantFeature[] }) {
  const t = useTranslations('chat.sharedFaq');
  const sources = useSharedFaqSources(features);
  if (!features.includes('catalog') && !features.includes('trade_in')) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('title')}</CardTitle>
        <CardDescription>{t('description', { examples: '{price}, {duration}' })}</CardDescription>
      </CardHeader>
      {sources.isError && !sources.data ? (
        <LoadFailed message={t('loadFailed')} onRetry={() => void sources.refetch()} />
      ) : !sources.data ? (
        <Skeleton className="h-24" aria-hidden="true" />
      ) : (
        <div className="flex flex-col gap-6">
          {sources.data.serviceTypes && (
            <FaqSource title={t('serviceTypes')} href="/service-templates" editLabel={t('editServiceTypes')} rows={sources.data.serviceTypes} />
          )}
          {sources.data.tradeIn && <FaqSource title={t('tradeInPages')} href="/trade-in?tab=pages" editLabel={t('editTradeIn')} rows={sources.data.tradeIn} />}
        </div>
      )}
    </Card>
  );
}

function FaqSource({ title, href, editLabel, rows }: { title: string; href: string; editLabel: string; rows: SharedFaqRow[] }) {
  const t = useTranslations('chat.sharedFaq');
  const used = rows.filter((row) => row.leftOutBy.length === 0);
  const leftOut = rows.filter((row) => row.leftOutBy.length > 0);
  return (
    <section className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold">
          {title}
          <span className="ml-2 font-normal text-muted-foreground">
            {rows.length === 0 ? t('noQuestions') : t('counts', { used: used.length, leftOut: leftOut.length })}
          </span>
        </h3>
        <Link href={href} className="text-sm text-accent-foreground underline-offset-4 hover:underline">
          {editLabel}
        </Link>
      </div>
      {leftOut.length > 0 && <FaqList rows={leftOut} />}
      {used.length > 0 && (
        <details>
          <summary className="cursor-pointer rounded text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring">{t('showUsed', { count: used.length })}</summary>
          <FaqList rows={used} className="mt-2" />
        </details>
      )}
    </section>
  );
}

function FaqList({ rows, className }: { rows: SharedFaqRow[]; className?: string }) {
  const t = useTranslations('chat.sharedFaq');
  return (
    <ul className={cn('divide-y divide-border rounded-xl border border-border', className)}>
      {rows.map((row) => {
        const leftOut = row.leftOutBy.length > 0;
        return (
          <li key={`${row.question}\n${row.answer}`} className="flex flex-col gap-1 p-3">
            <p className="text-sm font-medium">{row.question}</p>
            <p className="line-clamp-2 text-sm whitespace-pre-wrap text-muted-foreground">{row.answer}</p>
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <Badge tone={leftOut ? 'attention' : 'success'}>{leftOut ? t('leftOut', { placeholders: placeholderList(row.leftOutBy) }) : t('used')}</Badge>
              {row.on.length > 0 && <span>{row.on.join(', ')}</span>}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
