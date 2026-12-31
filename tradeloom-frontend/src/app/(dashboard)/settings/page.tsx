'use client';

import { Suspense } from 'react';
import { SettingsScreen } from '@/components/settings/SettingsScreen';

// The shop's settings and the person's own account (dashboard-redesign.md step 4f). The open tab
// is in the address (useSearchParams needs a Suspense boundary for the static build)
export default function SettingsPage() {
  return (
    <Suspense>
      <SettingsScreen />
    </Suspense>
  );
}
