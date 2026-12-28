'use client';

import { Suspense, useCallback, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { PageHeader } from '@/components/ui';
import { QuestionsTab } from '@/components/trade-in/QuestionsTab';
import { BasePricesTab } from '@/components/trade-in/BasePricesTab';
import { PreviewTab } from '@/components/trade-in/PreviewTab';
import { RequestsTab } from '@/components/trade-in/RequestsTab';
import { PagesTab } from '@/components/trade-in/PagesTab';

const TABS = [
  { id: 'requests', name: 'Requests' },
  { id: 'questions', name: 'Questions' },
  { id: 'prices', name: 'Base prices' },
  { id: 'pages', name: 'Pages' },
  { id: 'preview', name: 'Preview' },
] as const;
type TabId = (typeof TABS)[number]['id'];

const isTab = (id: string | null): id is TabId => TABS.some((t) => t.id === id);

// Trade-in: what the shop pays for a device (docs/design/trade-in.md)
export default function TradeInPage() {
  return (
    <Suspense fallback={<p className="text-sm text-gray-500">Loading…</p>}>
      <TradeInTabs />
    </Suspense>
  );
}

function TradeInTabs() {
  const { getToken } = useAuth();
  // ?tab=questions opens a tab (the dashboard's setup checklist links there); otherwise Requests
  const searchParams = useSearchParams();
  const [tab, setTab] = useState<TabId>(() => {
    const asked = searchParams.get('tab');
    return isTab(asked) ? asked : 'requests';
  });
  const [error, setError] = useState<string | null>(null);
  const onError = useCallback((message: string) => setError(message), []);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Trade-in"
        description="What you pay for a device: its base price (per value of the trade-in price attribute, e.g. storage), minus a percentage for each answer the customer gives. Requests are the sale baskets customers send from the store."
      />

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg">
          {error}
          <button type="button" aria-label="Dismiss" onClick={() => setError(null)} className="ml-2 text-red-500 hover:text-red-700">×</button>
        </div>
      )}

      <div className="border-b border-gray-200 flex gap-6">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`pb-2 text-sm font-medium border-b-2 -mb-px ${tab === t.id ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
          >
            {t.name}
          </button>
        ))}
      </div>

      {tab === 'requests' && <RequestsTab getToken={getToken} onError={onError} />}
      {tab === 'questions' && <QuestionsTab getToken={getToken} onError={onError} />}
      {tab === 'prices' && <BasePricesTab getToken={getToken} onError={onError} />}
      {tab === 'pages' && <PagesTab getToken={getToken} onError={onError} />}
      {tab === 'preview' && <PreviewTab getToken={getToken} onError={onError} />}
    </div>
  );
}
