'use client';

import { useParams } from 'next/navigation';
import { DemoScreen } from '@/components/owner/demos/DemoScreen';

// One demo (docs/design/go-to-market.md → M3)
export default function DemoPage() {
  const { demoId } = useParams<{ demoId: string }>();
  return <DemoScreen demoId={demoId} />;
}
