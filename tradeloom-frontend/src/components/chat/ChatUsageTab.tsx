'use client';

import Link from 'next/link';
import { useTranslations } from 'use-intl';
import { useLocaleTag } from '@/i18n/use-locale-tag';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/cn';
import type { ChatMonthStatistics } from '@/types';
import { monthLabel, usageShare } from './chat-usage';
import { UsageMeter } from './UsageMeter';
import { useChatStatistics } from './use-chat';

// The columns after the month (the website's numbers, kept a year without text); each has the
// messages chat.usage.columns.<key>.label and .title
const COLUMNS = ['answered', 'conversations', 'notAnswered', 'handedOff', 'overAllowance', 'leads', 'leadsContacted'] as const satisfies readonly (keyof Omit<
  ChatMonthStatistics,
  'month'
>)[];

/** This month against the plan's allowance, and the last twelve months in numbers */
export function ChatUsageTab() {
  const t = useTranslations('chat');
  const locale = useLocaleTag();
  const number = (value: number) => value.toLocaleString(locale);
  const statistics = useChatStatistics();

  if (statistics.isError && !statistics.data) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg bg-destructive-soft px-4 py-3 text-sm text-destructive">
        {t('usage.loadFailed')}
        <Button size="sm" variant="outline" onClick={() => void statistics.refetch()}>
          {t('tryAgain')}
        </Button>
      </div>
    );
  }
  if (!statistics.data) {
    return (
      <div className="flex flex-col gap-4" aria-hidden="true">
        <Skeleton className="h-32" />
        <Skeleton className="h-80" />
      </div>
    );
  }

  const { months, allowance } = statistics.data;
  const [current] = months;
  const { percent } = usageShare(current.answered, allowance);

  return (
    <div className="flex flex-col gap-6">
      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle>{t('usage.thisMonth', { month: monthLabel(current.month, locale) })}</CardTitle>
          <CardDescription>{t('usage.answeredOf', { answered: number(current.answered), allowance: number(allowance), percent })}</CardDescription>
        </CardHeader>
        <UsageMeter answered={current.answered} allowance={allowance} label={t('usage.progressLabel')} />
        <p className="text-xs text-muted-foreground">{t('usage.emailsNote')}</p>
        <p className="text-xs text-muted-foreground">
          {t.rich('usage.extraNote', {
            link: (chunks) => (
              <Link href="/settings?tab=billing" className="font-medium text-accent-foreground underline underline-offset-4">
                {chunks}
              </Link>
            ),
          })}
        </p>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('usage.lastTwelve')}</CardTitle>
          <CardDescription>{t('usage.tableNote')}</CardDescription>
        </CardHeader>
        <div className="hidden md:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('usage.month')}</TableHead>
                {COLUMNS.map((column) => (
                  <TableHead key={column} className="text-right">
                    {t(`usage.columns.${column}.label`)}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {months.map((month) => (
                <TableRow key={month.month}>
                  <TableCell className="whitespace-nowrap">{monthLabel(month.month, locale)}</TableCell>
                  {COLUMNS.map((column) => (
                    <TableCell key={column} className={cn('text-right tabular-nums', !month[column] && 'text-muted-foreground')}>
                      {number(month[column])}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <ul className="flex flex-col gap-3 md:hidden">
          {months.map((month) => (
            <li key={month.month} className="rounded-lg border border-border p-3">
              <h3 className="text-sm font-medium">{monthLabel(month.month, locale)}</h3>
              <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
                {COLUMNS.map((column) => (
                  <div key={column} className="contents">
                    <dt className="text-muted-foreground">{t(`usage.columns.${column}.label`)}</dt>
                    <dd className="text-right tabular-nums">{number(month[column])}</dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
        <section aria-labelledby="usage-columns" className="flex flex-col gap-2">
          <h3 id="usage-columns" className="text-sm font-medium">
            {t('usage.whatCounts')}
          </h3>
          <dl className="grid gap-x-4 gap-y-1 text-xs sm:grid-cols-[auto_1fr]">
            {COLUMNS.map((column) => (
              <div key={column} className="contents">
                <dt className="font-medium">{t(`usage.columns.${column}.label`)}</dt>
                <dd className="mb-1 text-muted-foreground sm:mb-0">{t(`usage.columns.${column}.title`)}</dd>
              </div>
            ))}
          </dl>
        </section>
      </Card>
    </div>
  );
}
