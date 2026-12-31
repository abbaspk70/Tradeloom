import * as React from 'react';
import { cn } from '@/lib/cn';

/** A first load's placeholder in the shape of what comes (docs/design/ui-rules.md → 9) */
export function Skeleton({ className, ...props }: React.ComponentProps<'div'>) {
  return <div data-slot="skeleton" aria-hidden="true" className={cn('animate-pulse rounded-lg bg-muted', className)} {...props} />;
}
