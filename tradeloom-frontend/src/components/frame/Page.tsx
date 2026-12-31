import * as React from 'react';
import { cn } from '@/lib/cn';

interface PageProps {
  title: React.ReactNode;
  /** One line under the title */
  description?: React.ReactNode;
  /** The page's main action (at most one primary button), at the title's right; full width at the bottom on a phone */
  actions?: React.ReactNode;
  /** Tabs or filters under the heading */
  toolbar?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}

/** Every moved screen's layout (docs/design/ui-rules.md → 4): the title (h1), a description, the main action, the content */
export function Page({ title, description, actions, toolbar, className, children }: PageProps) {
  return (
    <div className={cn('flex flex-col gap-6 font-sans text-foreground', className)}>
      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-2xl font-semibold">{title}</h1>
          {description && <p className="text-sm text-muted-foreground">{description}</p>}
        </div>
        {actions && <div className="fixed inset-x-0 bottom-16 z-30 flex gap-2 border-t border-border bg-card p-3 sm:static sm:z-auto sm:border-0 sm:bg-transparent sm:p-0 [&>*]:flex-1 sm:[&>*]:flex-none lg:bottom-0">{actions}</div>}
      </header>
      {toolbar}
      {children}
    </div>
  );
}
