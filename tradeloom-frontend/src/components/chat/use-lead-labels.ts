'use client';

import { useTranslations } from 'use-intl';
import type { ChatLeadStatus } from '@/types';
import { leadReasonKey } from './chat-lead';

/** A lead's status and hand-off reason in the screen's language */
export function useLeadLabels() {
  const t = useTranslations('leads');
  return {
    status: (status: ChatLeadStatus) => t(`status.${status}`),
    reason: (reason: string | null) => {
      const key = leadReasonKey(reason);
      return key ? t(`reason.${key}`) : (reason ?? '');
    },
  };
}
