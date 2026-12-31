'use client';

import { useTranslations } from 'use-intl';

import { useCallback, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { PageHeader } from '@/components/legacy';
import { ConversationsList } from '@/components/chat/ConversationsList';

// The website's conversations (docs/design/chatbot.md, the shop's screens): admins, feature `chat`
export default function ChatConversationsPage() {
  const t = useTranslations('conversations');
  const tc = useTranslations('common');
  const { getToken } = useAuth();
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

      <ConversationsList getToken={getToken} onError={onError} />
    </div>
  );
}
