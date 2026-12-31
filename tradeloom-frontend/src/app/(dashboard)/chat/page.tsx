'use client';

import { Suspense } from 'react';
import { ChatScreen } from '@/components/chat/ChatScreen';

// The shop's chatbot on its own website (docs/design/chatbot.md): admins, feature `chat`. The open
// tab is in the address (useSearchParams needs a Suspense boundary for the static build)
export default function ChatPage() {
  return (
    <Suspense>
      <ChatScreen />
    </Suspense>
  );
}
