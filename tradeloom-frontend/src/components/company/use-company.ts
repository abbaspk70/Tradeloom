'use client';

import { useEffect, useState } from 'react';
import { EMPTY_OPERATOR_PROFILE } from '@tradeloom/contracts';
import { companyApi } from '@/lib/api';
import type { OperatorProfile } from '@/types';

// Read once per page load: the sign-in pages' foot and the sidebar both show it
let loading: Promise<OperatorProfile> | null = null;

function loadCompany(): Promise<OperatorProfile> {
  loading ??= companyApi.get().catch(() => {
    // Not reachable now: show nothing, and try again on the next page
    loading = null;
    return EMPTY_OPERATOR_PROFILE;
  });
  return loading;
}

/** After the owner saves the details, every reader shows the new ones */
export function companyChanged(profile: OperatorProfile) {
  loading = Promise.resolve(profile);
}

/** Tradeloom's own company details (GET /company); null while loading */
export function useCompany(): OperatorProfile | null {
  const [company, setCompany] = useState<OperatorProfile | null>(null);
  useEffect(() => {
    let cancelled = false;
    loadCompany().then((profile) => {
      if (!cancelled) setCompany(profile);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return company;
}
