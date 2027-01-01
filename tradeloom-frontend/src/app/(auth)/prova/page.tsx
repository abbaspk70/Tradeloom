import type { Metadata } from 'next';
import { DemoLinkScreen } from '@/components/demo-link/DemoLinkScreen';

// A demo's page (docs/design/go-to-market.md → M3b): opened only from an emailed link, never listed
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function DemoLinkPage() {
  return <DemoLinkScreen />;
}
