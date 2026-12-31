'use client';

import { Suspense, useCallback, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'use-intl';
import { useAuth } from '@/contexts/AuthContext';
import { PageHeader } from '@/components/legacy';
import { QuestionsTab } from '@/components/trade-in/QuestionsTab';
import { BasePricesTab } from '@/components/trade-in/BasePricesTab';
import { PreviewTab } from '@/components/trade-in/PreviewTab';
import { RequestsTab } from '@/components/trade-in/RequestsTab';
import { PagesTab } from '@/components/trade-in/PagesTab';

const TABS = ['requests', 'questions', 'prices', 'pages', 'preview'] as const;
type TabId = (typeof TABS)[number];

const isTab = (id: string | null): id is TabId => TABS.some((tab) => tab === id);

// Trade-in: what the shop pays for a device (docs/design/trade-in.md)
export default function TradeInPage() {
  const tc = useTranslations('common');
  return (
    <Suspense fallback={<p className="text-sm text-gray-500">{tc('loading')}</p>}>
      <TradeInTabs />
    </Suspense>
  );
}

function TradeInTabs() {
  const t = useTranslations('tradeIn');
  const tc = useTranslations('common');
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
        title={t('title')}
        description={t('description')}
      />

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg">
          {error}
          <button type="button" aria-label={tc('dismiss')} onClick={() => setError(null)} className="ml-2 text-red-500 hover:text-red-700">×</button>
        </div>
      )}

      <div className="border-b border-gray-200 flex gap-6">
        {TABS.map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={tab === id}
            onClick={() => setTab(id)}
            className={`pb-2 text-sm font-medium border-b-2 -mb-px ${tab === id ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
          >
            {t(`tabs.${id}`)}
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
