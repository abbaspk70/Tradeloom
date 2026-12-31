'use client';

import { Suspense } from 'react';
import { ConversationsScreen } from '@/components/conversations/ConversationsScreen';

// The website's conversations (docs/design/chatbot.md, the shop's screens): admins, feature `chat`. The
// state is in the address (useSearchParams needs a Suspense boundary for the static build)
export default function ChatConversationsPage() {
  return (
    <Suspense>
      <ConversationsScreen />
    </Suspense>
  );
}
