'use client';

import { Suspense } from 'react';
import { UnansweredScreen } from '@/components/unanswered/UnansweredScreen';

// What the bot could not answer (docs/design/chatbot.md, the shop's screens): admins, feature `chat`. The open conversation's
// state is in the address (useSearchParams needs a Suspense boundary for the static build)
export default function ChatUnansweredPage() {
  return (
    <Suspense>
      <UnansweredScreen />
    </Suspense>
  );
}
