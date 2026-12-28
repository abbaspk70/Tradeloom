'use client';

import { useCallback, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { PageHeader } from '@/components/ui';
import { ConversationsList } from '@/components/chat/ConversationsList';

// The website's conversations (docs/design/chatbot.md, the shop's screens): admins, feature `chat`
export default function ChatConversationsPage() {
  const { getToken } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const onError = useCallback((message: string) => setError(message), []);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Conversations"
        description="What visitors asked the chat on your website and what it answered. Your own tests in Try it are not listed. Conversations are deleted after the days set in the chat's settings."
      />

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg">
          {error}
          <button type="button" aria-label="Dismiss" onClick={() => setError(null)} className="ml-2 text-red-500 hover:text-red-700">×</button>
        </div>
      )}

      <ConversationsList getToken={getToken} onError={onError} />
    </div>
  );
}
