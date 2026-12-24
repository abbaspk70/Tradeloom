'use client';

import { useCallback, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { PageHeader } from '@/components/ui';
import { ChatSettingsTab } from '@/components/chat/ChatSettingsTab';
import { ChatWebsiteTab } from '@/components/chat/ChatWebsiteTab';
import { ChatKnowledgeTab } from '@/components/chat/ChatKnowledgeTab';
import { ChatTryTab } from '@/components/chat/ChatTryTab';

const TABS = [
  { id: 'settings', name: 'Settings' },
  { id: 'website', name: 'On your website' },
  { id: 'knowledge', name: 'Knowledge' },
  { id: 'try', name: 'Try it' },
] as const;
type TabId = (typeof TABS)[number]['id'];

// The shop's chatbot on its own website (docs/design/chatbot.md): admins, feature `chat`
export default function ChatPage() {
  const { getToken } = useAuth();
  const [tab, setTab] = useState<TabId>('settings');
  const [error, setError] = useState<string | null>(null);
  const onError = useCallback((message: string) => setError(message), []);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Chat"
        description="A chatbot on your own website that answers visitors from your services, prices, locations and opening hours, and passes them to you with a contact form when it cannot help."
      />

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg">
          {error}
          <button onClick={() => setError(null)} className="ml-2 text-red-500 hover:text-red-700">×</button>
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

      {tab === 'settings' && <ChatSettingsTab getToken={getToken} onError={onError} />}
      {tab === 'website' && <ChatWebsiteTab getToken={getToken} onError={onError} />}
      {tab === 'knowledge' && <ChatKnowledgeTab getToken={getToken} onError={onError} />}
      {tab === 'try' && <ChatTryTab getToken={getToken} />}
    </div>
  );
}
