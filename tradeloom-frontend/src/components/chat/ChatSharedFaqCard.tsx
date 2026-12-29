'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';
import { serviceTemplateApi, tradeInApi } from '@/lib/api';
import { Card, CardHeader } from '@/components/ui';
import { placeholderList, serviceTypeFaqRows, tradeInFaqRows, type SharedFaqRow } from './chat-shared-faq';

interface Loaded {
  serviceTypes: SharedFaqRow[] | null;
  tradeIn: SharedFaqRow[] | null;
}

/**
 * The service types' and trade-in pages' FAQ entries, each marked as used by the bot or
 * left out with the placeholders that leave it out (the bot's own rule, chatFaqLeftOutBy),
 * so a shop sees which of them the chat answers from (docs/design/chatbot.md § 10)
 */
export function ChatSharedFaqCard({ getToken, onError }: { getToken: () => string | null; onError: (message: string) => void }) {
  const features = useAuth().user?.features ?? [];
  const hasCatalog = features.includes('catalog');
  const hasTradeIn = features.includes('trade_in');
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(() => {
    const token = getToken();
    if (!token || (!hasCatalog && !hasTradeIn)) return;
    let cancelled = false;
    Promise.all([
      hasCatalog ? serviceTemplateApi.getAll(token).then(serviceTypeFaqRows) : null,
      hasTradeIn ? tradeInApi.getPageTemplates(token).then((templates) => tradeInFaqRows(templates.faq)) : null,
    ])
      .then(([serviceTypes, tradeIn]) => {
        if (!cancelled) setLoaded({ serviceTypes, tradeIn });
      })
      .catch((err: unknown) => {
        if (!cancelled) onError(err instanceof Error ? err.message : 'The pages’ questions could not be loaded');
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, onError, hasCatalog, hasTradeIn]);

  if (!hasCatalog && !hasTradeIn) return null;

  return (
    <Card>
      <CardHeader
        title="Questions and answers on your pages"
        description="The bot also answers from the FAQ your service types and trade-in pages show. An entry with a value that differs from page to page, such as {price} or {duration}, is left out: the bot answers that from each service’s or device’s own facts. To have it used, write the entry without those placeholders, or add the question to your own questions above."
      />
      {!loaded ? (
        <p className="mt-4 text-sm text-gray-500">Loading…</p>
      ) : (
        <div className="mt-4 space-y-6">
          {loaded.serviceTypes && (
            <FaqSource title="Service types" href="/service-templates" editLabel="Edit on Service types" rows={loaded.serviceTypes} />
          )}
          {loaded.tradeIn && (
            <FaqSource title="Trade-in pages" href="/trade-in?tab=pages" editLabel="Edit on Trade-in → Pages" rows={loaded.tradeIn} />
          )}
        </div>
      )}
    </Card>
  );
}

function FaqSource({ title, href, editLabel, rows }: { title: string; href: string; editLabel: string; rows: SharedFaqRow[] }) {
  const used = rows.filter((row) => row.leftOutBy.length === 0);
  const leftOut = rows.filter((row) => row.leftOutBy.length > 0);
  return (
    <section>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold text-gray-900">
          {title}
          <span className="ml-2 font-normal text-gray-600">
            {rows.length === 0 ? 'no questions yet' : `${used.length} used by the bot, ${leftOut.length} left out`}
          </span>
        </h3>
        <Link href={href} className="text-sm text-indigo-700 hover:underline">
          {editLabel}
        </Link>
      </div>
      {leftOut.length > 0 && (
        <ul className="mt-2 divide-y divide-gray-100">
          {leftOut.map((row) => (
            <FaqRow key={`${row.question}\n${row.answer}`} row={row} />
          ))}
        </ul>
      )}
      {used.length > 0 && (
        <details className="mt-2">
          <summary className="cursor-pointer text-sm text-gray-700">Show the {used.length} the bot uses</summary>
          <ul className="mt-2 divide-y divide-gray-100">
            {used.map((row) => (
              <FaqRow key={`${row.question}\n${row.answer}`} row={row} />
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function FaqRow({ row }: { row: SharedFaqRow }) {
  const leftOut = row.leftOutBy.length > 0;
  return (
    <li className="py-2">
      <p className="text-sm font-medium text-gray-900">{row.question}</p>
      <p className="mt-0.5 line-clamp-2 whitespace-pre-wrap text-sm text-gray-600">{row.answer}</p>
      <p className="mt-1 text-xs text-gray-500">
        <span className={leftOut ? 'font-medium text-amber-700' : 'font-medium text-green-700'}>
          {leftOut ? `Left out: uses ${placeholderList(row.leftOutBy)}` : 'Used by the bot'}
        </span>
        {row.on.length > 0 && <span> · {row.on.join(', ')}</span>}
      </p>
    </li>
  );
}
