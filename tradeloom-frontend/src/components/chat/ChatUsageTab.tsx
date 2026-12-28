'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { chatApi } from '@/lib/api';
import { Card, CardHeader } from '@/components/ui';
import { monthLabel, usageShare } from './chat-usage';
import type { ChatMonthStatistics, ChatStatistics } from '@/types';

interface ChatUsageTabProps {
  getToken: () => string | null;
  onError: (message: string) => void;
}

const message = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);
const number = (value: number) => value.toLocaleString('sv-SE');

// The table's columns after the month (the website's numbers, kept a year without text)
const COLUMNS: { key: keyof Omit<ChatMonthStatistics, 'month'>; label: string; title: string }[] = [
  { key: 'answered', label: 'Answered', title: 'Messages the chat answered, Try it included (these count toward the allowance)' },
  { key: 'conversations', label: 'Conversations', title: 'Conversations started on your website' },
  { key: 'notAnswered', label: 'Not answered', title: 'Answers where the chat had nothing to answer with' },
  { key: 'handedOff', label: 'Contact form shown', title: 'Conversations where the contact form was shown' },
  { key: 'overAllowance', label: 'Over the allowance', title: 'Messages left unanswered because the month was used up' },
  { key: 'leads', label: 'Leads', title: 'Contact forms sent' },
  { key: 'leadsContacted', label: 'Contacted', title: 'Leads first marked contacted in the month' },
];

/** This month against the plan's allowance, and the last twelve months in numbers. */
export function ChatUsageTab({ getToken, onError }: ChatUsageTabProps) {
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
        if (!cancelled) onError(message(err, 'Failed to load the usage'));
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, onError]);

  if (!statistics) return <p className="text-sm text-gray-500">Loading…</p>;
  const [current] = statistics.months;
  const share = usageShare(current.answered, statistics.allowance);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader title={`This month: ${monthLabel(current.month)}`} />
        <div className="space-y-2">
          <p className="text-sm text-gray-700">
            {number(current.answered)} of {number(statistics.allowance)} messages answered ({share.percent} %).
          </p>
          <div className="h-2 rounded-full bg-gray-100 overflow-hidden" role="progressbar" aria-label="Messages answered this month" aria-valuenow={share.percent} aria-valuemin={0} aria-valuemax={100}>
            <div className={`h-full ${share.color}`} style={{ width: `${share.percent}%` }} />
          </div>
          <p className="text-xs text-gray-500">
            Your admins get an email at 80 % and at 100 %. When all are used, the chat shows visitors the contact form instead of answering until the month ends.
          </p>
          <p className="text-xs text-gray-500">
            The allowance includes extra messages bought this month.{' '}
            <Link href="/settings?tab=billing" className="text-blue-600 underline">
              Buy extra messages
            </Link>
          </p>
        </div>
      </Card>

      <Card>
        <CardHeader title="The last twelve months" />
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="bg-gray-50 text-left text-gray-600">
              <tr>
                <th className="px-3 py-2 font-medium">Month</th>
                {COLUMNS.map((column) => (
                  <th key={column.key} className="px-3 py-2 font-medium text-right" title={column.title}>
                    {column.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {statistics.months.map((month) => (
                <tr key={month.month}>
                  <td className="px-3 py-2 whitespace-nowrap">{monthLabel(month.month)}</td>
                  {COLUMNS.map((column) => (
                    <td key={column.key} className={`px-3 py-2 text-right ${month[column.key] ? 'text-gray-900' : 'text-gray-500'}`}>
                      {number(month[column.key])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-gray-500">
          Plain numbers without any text, kept a year. Hover a column&apos;s name for what it counts.
        </p>
      </Card>
    </div>
  );
}
