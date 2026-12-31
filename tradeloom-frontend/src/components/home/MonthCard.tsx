'use client';

import Link from 'next/link';
import { useTranslations } from 'use-intl';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useLocaleTag } from '@/i18n/use-locale-tag';
import type { Viewer } from '@/lib/permissions';
import { useChatStatistics } from './use-home-data';

/** This month's chat in four numbers (the statistics are kept per month, on the shop's clock) */
export function MonthCard({ viewer }: { viewer: Viewer }) {
  const t = useTranslations('home.month');
  const localeTag = useLocaleTag();
  const statistics = useChatStatistics(viewer);
  const month = statistics.data?.months[0];
  if (statistics.isError) return null;
  const numbers = month
    ? [
        { label: t('conversations'), value: month.conversations },
        { label: t('answered'), value: month.answered },
        { label: t('leads'), value: month.leads },
        { label: t('contacted'), value: month.leadsContacted },
      ]
    : [];
  return (
    <section aria-labelledby="home-month">
      <Card>
        <CardHeader>
          <CardTitle id="home-month">{t('title')}</CardTitle>
        </CardHeader>
        {!month ? (
          <Skeleton className="h-24" />
        ) : (
          <dl className="grid grid-cols-2 gap-4">
            {numbers.map(({ label, value }) => (
              <div key={label} className="flex flex-col-reverse gap-0.5">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="text-2xl font-semibold tabular-nums">{value.toLocaleString(localeTag)}</dd>
              </div>
            ))}
          </dl>
        )}
        <Link href="/chat?tab=usage" className="text-sm font-medium text-accent-foreground underline-offset-4 hover:underline">
          {t('usage')}
        </Link>
      </Card>
    </section>
  );
}
