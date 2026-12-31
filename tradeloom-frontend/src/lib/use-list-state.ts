'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useMemo } from 'react';
import { changeListState, listQueryString, readListState, type ListChange, type ListSpec, type ListState } from './list-state';

export interface ListStateApi<S extends ListSpec> {
  state: ListState<S>;
  /** Navigates to the changed state: a new history entry, so back undoes it, or with `replace` (typed search) none */
  change: (change: ListChange<S>, options?: { replace?: boolean }) => void;
  /** The address of a changed state, for a link (a row opening its record) */
  href: (change: ListChange<S>) => string;
}

/**
 * A list's state in the address (ui-rules.md → 6): read from the query string, changed by
 * navigating, so back and reload keep it. The page using it needs a Suspense boundary
 * (useSearchParams).
 */
export function useListState<S extends ListSpec>(spec: S): ListStateApi<S> {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const state = useMemo(() => readListState(spec, new URLSearchParams(params.toString())), [spec, params]);
  const href = useCallback((update: ListChange<S>) => `${pathname}${listQueryString(spec, changeListState(spec, state, update))}`, [pathname, spec, state]);
  const change = useCallback(
    (update: ListChange<S>, options?: { replace?: boolean }) => {
      if (options?.replace) router.replace(href(update), { scroll: false });
      else router.push(href(update), { scroll: false });
    },
    [href, router],
  );
  return { state, change, href };
}
