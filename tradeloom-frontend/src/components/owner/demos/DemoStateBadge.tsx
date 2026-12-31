import { Badge } from '@/components/ui/badge';
import type { Demo } from '@/types';
import { demoState } from './demo-form';

/** A demo's state in words (not colour alone): days left, waiting for the owner, or the invitation ran out */
export function DemoStateBadge({ demo }: { demo: Demo }) {
  const state = demoState(demo);
  switch (state.key) {
    case 'handedOver':
      return <Badge tone="accent">{`Handed over: waiting for ${demo.handOver?.email ?? 'the owner'}`}</Badge>;
    case 'handOverExpired':
      return <Badge tone="attention">Hand-over not accepted: invitation ran out</Badge>;
    case 'demo':
      return <Badge tone="neutral">{state.daysLeft === 1 ? 'Deleted in 1 day' : `Deleted in ${state.daysLeft} days`}</Badge>;
  }
}
