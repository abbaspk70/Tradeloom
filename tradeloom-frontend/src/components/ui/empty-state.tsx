import type { LucideIcon } from 'lucide-react';
import * as React from 'react';
import { cn } from '@/lib/cn';

interface EmptyStateProps {
  icon: LucideIcon;
  title: React.ReactNode;
  /** What would be here and where it comes from */
  children?: React.ReactNode;
  /** The action that fills it, or Rensa filtren for a filtered list (ui-rules.md → 9) */
  action?: React.ReactNode;
  className?: string;
}

/** An empty list or card: what would be here and the action that fills it */
export function EmptyState({ icon: Icon, title, children, action, className }: EmptyStateProps) {
  return (
    <div data-slot="empty-state" className={cn('flex flex-col items-center gap-2 rounded-lg bg-muted px-4 py-8 text-center font-sans', className)}>
      <Icon className="size-6 text-muted-foreground" aria-hidden="true" />
      <p className="text-sm font-medium">{title}</p>
      {children && <div className="max-w-prose text-sm text-muted-foreground">{children}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
