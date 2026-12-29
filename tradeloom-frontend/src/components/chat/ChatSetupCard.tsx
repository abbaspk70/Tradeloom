'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'use-intl';
import { businessProfileApi, chatApi, locationApi } from '@/lib/api';
import { SetupChecklist } from '@/components/dashboard/SetupChecklist';
import { chatSetupSteps, type ChatSetupStep } from './chat-setup';

/**
 * The dashboard's checklist for a shop's chat (step 4c): what is left before the chat
 * answers on its website. Shown to admins until every step is done.
 */
export function ChatSetupCard({ getToken }: { getToken: () => string | null }) {
  const t = useTranslations('setupCards');
  const [steps, setSteps] = useState<ChatSetupStep[] | null>(null);

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    Promise.all([
      businessProfileApi.get(token),
      locationApi.getAll(token),
      chatApi.getKnowledge(token),
      chatApi.getSettings(token),
      chatApi.getConversations(token, { limit: 1 }),
      chatApi.getStatistics(token),
    ])
      .then(([profile, locations, knowledge, settings, conversations, statistics]) => {
        if (!cancelled) {
          setSteps(
            chatSetupSteps({
              profile,
              locations,
              knowledge,
              settings,
              hasConversation: conversations.meta.total > 0,
              hasAnswered: statistics.months.some((month) => month.answered > 0),
            }),
          );
        }
      })
      .catch((err: unknown) => console.error('Failed to read the chat setup:', err));
    return () => {
      cancelled = true;
    };
  }, [getToken]);

  if (!steps || steps.every((step) => step.done)) return null;
  const left = steps.filter((step) => !step.done).length;
  return (
    <SetupChecklist
      title={t('chatTitle')}
      description={t('chatText', { done: steps.length - left, total: steps.length })}
      steps={steps}
    />
  );
}
