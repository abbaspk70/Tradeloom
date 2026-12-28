'use client';

import { useCallback, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { PageHeader } from '@/components/ui';
import { LeadsList } from '@/components/chat/LeadsList';

// The chat's leads (docs/design/chatbot.md § 9): Staff and Admins, feature `chat`
export default function ChatLeadsPage() {
  const { getToken } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const onError = useCallback((message: string) => setError(message), []);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Leads"
        description="Visitors who sent the chat's contact form. Answer them, then mark them contacted; close the ones that are done or spam. They are deleted with their conversation after the days set in the chat's settings, counted from the last change."
      />

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg">
          {error}
          <button type="button" aria-label="Dismiss" onClick={() => setError(null)} className="ml-2 text-red-500 hover:text-red-700">×</button>
        </div>
      )}

      <LeadsList getToken={getToken} onError={onError} />
    </div>
  );
}
