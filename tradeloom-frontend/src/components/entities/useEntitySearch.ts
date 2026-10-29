'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { entityApi } from '@/lib/api';
import type { Entity, PageMeta } from '@/types';

interface EntitySearchResult {
  key: string;
  entities: Entity[];
  meta: PageMeta | null;
}

/**
 * One page of entities (with variants) matching `search`, fetched from the server:
 * debounced 300 ms, a new search starts at page 1, and a response for an older
 * query is ignored. For pickers and checklists; never load the whole entity list.
 */
export function useEntitySearch(search: string, { enabled = true, limit = 50 } = {}) {
  const { getToken } = useAuth();
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<EntitySearchResult | null>(null);

  const trimmed = search.trim();
  const [previousSearch, setPreviousSearch] = useState(trimmed);
  if (previousSearch !== trimmed) {
    setPreviousSearch(trimmed);
    setPage(1);
  }
  const key = JSON.stringify({ trimmed, page, limit });

  useEffect(() => {
    if (!enabled) return;
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      entityApi
        .getPage(token, { search: trimmed || undefined, page, limit })
        .then((response) => {
          if (!cancelled) setResult({ key, entities: response.data, meta: response.meta });
        })
        .catch(() => {
          if (!cancelled) setResult({ key, entities: [], meta: null });
        });
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [getToken, enabled, trimmed, page, limit, key]);

  return {
    entities: result?.entities ?? [],
    meta: result?.meta ?? null,
    isLoading: enabled && result?.key !== key,
    setPage,
  };
}
