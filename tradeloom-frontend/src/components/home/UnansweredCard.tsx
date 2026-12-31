'use client';

import { CheckCircle2 } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'use-intl';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import type { Viewer } from '@/lib/permissions';
import { HOME_UNANSWERED, useUnansweredQuestions } from './use-home-data';

/** The questions the bot could not answer, most asked first: what to teach it next */
export function UnansweredCard({ viewer }: { viewer: Viewer }) {
  const t = useTranslations('home.unanswered');
  const unanswered = useUnansweredQuestions(viewer);
  const groups = unanswered.data?.groups.slice(0, HOME_UNANSWERED) ?? [];
  return (
    <section aria-labelledby="home-unanswered">
      <Card>
        <CardHeader>
          <CardTitle id="home-unanswered">{t('title')}</CardTitle>
          <CardDescription>{t('description')}</CardDescription>
        </CardHeader>
        {unanswered.isPending ? (
          <Skeleton className="h-20" />
        ) : unanswered.isError ? (
          <div className="flex flex-wrap items-center gap-3 text-sm text-destructive">
            {t('loadFailed')}
            <Button size="sm" variant="outline" onClick={() => void unanswered.refetch()}>
              {t('retry')}
            </Button>
          </div>
        ) : groups.length === 0 ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <CheckCircle2 className="size-4 text-success" aria-hidden="true" />
            {t('empty')}
          </p>
        ) : (
          <>
            <ul className="flex flex-col gap-2">
              {groups.map((group) => (
                <li key={`${group.lastAskedAt}-${group.questions[0]?.conversationId ?? ""}`} className="flex items-start justify-between gap-3 rounded-lg bg-muted px-3 py-2 text-sm">
                  <span className="line-clamp-2">“{group.questions[0]?.text}”</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{t('asked', { count: group.count })}</span>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm font-medium">
              <Link href="/chat?tab=knowledge" className="text-accent-foreground underline-offset-4 hover:underline">
                {t('addAnswer')}
              </Link>
              <Link href="/chat/unanswered" className="text-accent-foreground underline-offset-4 hover:underline">
                {t('all')}
              </Link>
            </div>
          </>
        )}
      </Card>
    </section>
  );
}
