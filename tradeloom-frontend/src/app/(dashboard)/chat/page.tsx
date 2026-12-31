'use client';

import { useTranslations } from 'use-intl';

import { Suspense, useCallback, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { PageHeader } from '@/components/legacy';
import { ChatSettingsTab } from '@/components/chat/ChatSettingsTab';
import { ChatLookTab } from '@/components/chat/ChatLookTab';
import { ChatWebsiteTab } from '@/components/chat/ChatWebsiteTab';
import { ChatKnowledgeTab } from '@/components/chat/ChatKnowledgeTab';
import { ChatTryTab } from '@/components/chat/ChatTryTab';
import { ChatUsageTab } from '@/components/chat/ChatUsageTab';

// Labels: the messages chat.tabs.<id>
const TABS = [{ id: 'settings' }, { id: 'look' }, { id: 'website' }, { id: 'knowledge' }, { id: 'try' }, { id: 'usage' }] as const;
type TabId = (typeof TABS)[number]['id'];

// ?tab=usage opens a tab (the usage email links there); anything else opens Settings
const tabOf = (value: string | null): TabId => TABS.find((t) => t.id === value)?.id ?? 'settings';

// The shop's chatbot on its own website (docs/design/chatbot.md): admins, feature `chat`
export default function ChatPage() {
  return (
    <Suspense fallback={null}>
      <ChatTabs />
    </Suspense>
  );
}

function ChatTabs() {
  const t = useTranslations('chat');
  const tc = useTranslations('common');
  const { getToken } = useAuth();
  const requested = tabOf(useSearchParams().get('tab'));
  const [tab, setTab] = useState<TabId>(requested);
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
        {TABS.map((item) => (
          <button
            key={item.id}
            onClick={() => setTab(item.id)}
            className={`pb-2 text-sm font-medium border-b-2 -mb-px ${tab === item.id ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
          >
            {t(`tabs.${item.id}`)}
          </button>
        ))}
      </div>

      {tab === 'settings' && <ChatSettingsTab getToken={getToken} onError={onError} />}
      {tab === 'look' && <ChatLookTab getToken={getToken} onError={onError} />}
      {tab === 'website' && <ChatWebsiteTab getToken={getToken} onError={onError} />}
      {tab === 'knowledge' && <ChatKnowledgeTab getToken={getToken} onError={onError} />}
      {tab === 'try' && <ChatTryTab getToken={getToken} />}
      {tab === 'usage' && <ChatUsageTab getToken={getToken} onError={onError} />}
    </div>
  );
}
