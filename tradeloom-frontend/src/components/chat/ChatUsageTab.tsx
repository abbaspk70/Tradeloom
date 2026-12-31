'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'use-intl';
import { useLocaleTag } from '@/i18n/use-locale-tag';
import { chatApi } from '@/lib/api';
import { Card, CardHeader } from '@/components/legacy';
import { monthLabel, usageShare } from './chat-usage';
import type { ChatMonthStatistics, ChatStatistics } from '@/types';

interface ChatUsageTabProps {
  getToken: () => string | null;
  onError: (message: string) => void;
}

const message = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);

// The table's columns after the month (the website's numbers, kept a year without text);
// each has the messages chat.usage.columns.<key>.label and .title
const COLUMNS = [
  'answered',
  'conversations',
  'notAnswered',
  'handedOff',
  'overAllowance',
  'leads',
  'leadsContacted',
] as const satisfies readonly (keyof Omit<ChatMonthStatistics, 'month'>)[];

/** This month against the plan's allowance, and the last twelve months in numbers. */
export function ChatUsageTab({ getToken, onError }: ChatUsageTabProps) {
  const t = useTranslations('chat.usage');
  const tc = useTranslations('common');
  const locale = useLocaleTag();
  const number = (value: number) => value.toLocaleString(locale);
  const [statistics, setStatistics] = useState<ChatStatistics | null>(null);

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    chatApi
      .getStatistics(token)
      .then((loaded) => {
        if (!cancelled) setStatistics(loaded);
      })
      .catch((err: unknown) => {
        if (!cancelled) onError(message(err, t('loadFailed')));
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, onError, t]);

  if (!statistics) return <p className="text-sm text-gray-500">{tc('loading')}</p>;
  const [current] = statistics.months;
  const share = usageShare(current.answered, statistics.allowance);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader title={t('thisMonth', { month: monthLabel(current.month, locale) })} />
        <div className="space-y-2">
          <p className="text-sm text-gray-700">
            {t('answeredOf', { answered: number(current.answered), allowance: number(statistics.allowance), percent: share.percent })}
          </p>
          <div className="h-2 rounded-full bg-gray-100 overflow-hidden" role="progressbar" aria-label={t('progressLabel')} aria-valuenow={share.percent} aria-valuemin={0} aria-valuemax={100}>
            <div className={`h-full ${share.color}`} style={{ width: `${share.percent}%` }} />
          </div>
          <p className="text-xs text-gray-500">
            {t('emailsNote')}
          </p>
          <p className="text-xs text-gray-500">
            {t.rich('extraNote', {
              link: (chunks) => (
                <Link href="/settings?tab=billing" className="text-blue-600 underline">
                  {chunks}
                </Link>
              ),
            })}
          </p>
        </div>
      </Card>

      <Card>
        <CardHeader title={t('lastTwelve')} />
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="bg-gray-50 text-left text-gray-600">
              <tr>
                <th className="px-3 py-2 font-medium">{t('month')}</th>
                {COLUMNS.map((column) => (
                  <th key={column} className="px-3 py-2 font-medium text-right" title={t(`columns.${column}.title`)}>
                    {t(`columns.${column}.label`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {statistics.months.map((month) => (
                <tr key={month.month}>
                  <td className="px-3 py-2 whitespace-nowrap">{monthLabel(month.month, locale)}</td>
                  {COLUMNS.map((column) => (
                    <td key={column} className={`px-3 py-2 text-right ${month[column] ? 'text-gray-900' : 'text-gray-500'}`}>
                      {number(month[column])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-gray-500">
          {t('tableNote')}
        </p>
      </Card>
    </div>
  );
}
