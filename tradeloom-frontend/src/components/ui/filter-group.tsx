'use client';

import { ToggleGroup as ToggleGroupPrimitive } from 'radix-ui';
import * as React from 'react';
import { cn } from '@/lib/cn';

interface FilterGroupProps {
  /** What the choice filters ("Status"), for screen readers */
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  children: React.ReactNode;
  className?: string;
}

/**
 * One filter's values side by side (a list's status: Nya, Kontaktade, …, Alla); exactly one
 * is on, so choosing the one already on does nothing. Its value lives in the address
 * (useListState).
 */
export function FilterGroup({ label, value, onValueChange, children, className }: FilterGroupProps) {
  return (
    <ToggleGroupPrimitive.Root
      type="single"
      aria-label={label}
      value={value}
      onValueChange={(next) => {
        if (next) onValueChange(next);
      }}
      className={cn('flex w-fit max-w-full gap-1 overflow-x-auto rounded-lg bg-muted p-1 font-sans', className)}
    >
      {children}
    </ToggleGroupPrimitive.Root>
  );
}

export function FilterGroupItem({ className, ...props }: React.ComponentProps<typeof ToggleGroupPrimitive.Item>) {
  return (
    <ToggleGroupPrimitive.Item
      className={cn(
        'inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-sm font-medium whitespace-nowrap text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-[state=on]:bg-card data-[state=on]:text-foreground data-[state=on]:shadow-sm',
        className,
      )}
      {...props}
    />
  );
}
