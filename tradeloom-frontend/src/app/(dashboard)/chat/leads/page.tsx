'use client';

import { Suspense } from 'react';
import { LeadsScreen } from '@/components/leads/LeadsScreen';

// The chat's leads (docs/design/chatbot.md § 9): Staff and Admins, feature `chat`. The list's
// state is in the address (useSearchParams needs a Suspense boundary for the static build)
export default function ChatLeadsPage() {
  return (
    <Suspense>
      <LeadsScreen />
    </Suspense>
  );
}
