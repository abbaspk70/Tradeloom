'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { businessProfileApi, chatApi, locationApi } from '@/lib/api';
import { Card, CardHeader } from '@/components/ui';
import { chatSetupSteps, type ChatSetupStep } from './chat-setup';

/**
 * The dashboard's checklist for a shop's chat (step 4c): what is left before the chat
 * answers on its website. Shown to admins until every step is done.
 */
export function ChatSetupCard({ getToken }: { getToken: () => string | null }) {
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
    ])
      .then(([profile, locations, knowledge, settings, conversations]) => {
        if (!cancelled) {
          setSteps(chatSetupSteps({ profile, locations, knowledge, settings, hasConversation: conversations.meta.total > 0 }));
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
    <Card>
      <CardHeader
        title="Get your chat working"
        description={`${steps.length - left} of ${steps.length} done. The bot answers only from what you add here.`}
      />
      <ol className="mt-4 space-y-2">
        {steps.map((step, index) => (
          <li key={step.key}>
            <Link
              href={step.href}
              className={`flex items-start gap-3 rounded-md border p-3 ${step.done ? 'border-gray-100 bg-gray-50' : 'border-gray-200 hover:border-blue-300 hover:bg-blue-50'}`}
            >
              <span
                aria-label={step.done ? 'Done' : 'To do'}
                className={`mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full text-xs ${step.done ? 'bg-green-600 text-white' : 'border border-gray-300 text-gray-500'}`}
              >
                {step.done ? '✓' : index + 1}
              </span>
              <span>
                <span className={`block text-sm font-medium ${step.done ? 'text-gray-500 line-through' : 'text-gray-900'}`}>{step.label}</span>
                {!step.done && <span className="block text-xs text-gray-600">{step.hint}</span>}
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </Card>
  );
}
