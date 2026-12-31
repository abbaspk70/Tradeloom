'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'use-intl';
import { chatApi } from '@/lib/api';
import { Card } from '@/components/legacy';
import { ConversationModal } from './ConversationModal';
import { formatChatTime } from './ConversationMessages';
import type { ChatUnanswered } from '@/types';

interface UnansweredQuestionsProps {
  getToken: () => string | null;
  onError: (message: string) => void;
}

const message = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);

/** What visitors asked that the bot could not answer, similar questions together, most asked first. */
export function UnansweredQuestions({ getToken, onError }: UnansweredQuestionsProps) {
  const t = useTranslations('unanswered');
  const tc = useTranslations('common');
  const [result, setResult] = useState<ChatUnanswered | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  // Bumped after a delete so the questions are read again
  const [reload, setReload] = useState(0);
  const close = useCallback(() => setOpenId(null), []);
  const deleted = useCallback(() => {
    setOpenId(null);
    setReload((count) => count + 1);
  }, []);

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    chatApi
      .getUnanswered(token)
      .then((answer) => {
        if (!cancelled) setResult(answer);
      })
      .catch((err: unknown) => {
        if (!cancelled) onError(message(err, t('loadFailed')));
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, onError, reload, t]);

  if (!result) return <p className="text-sm text-gray-500">{tc('loading')}</p>;

  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-600">
        {result.questions === 0
          ? t('allAnswered')
          : t('summary', { questions: result.questions, groups: result.groups.length })}{' '}
        {t.rich('addMissing', {
          link: (chunks) => (
            <Link href="/chat?tab=knowledge" className="text-indigo-700 underline">
              {chunks}
            </Link>
          ),
        })}
      </p>

      {result.groups.map((group) => (
        <Card key={`${group.lastAskedAt}-${group.questions[0].conversationId}`}>
          <div className="space-y-2">
            <div className="flex flex-wrap items-baseline gap-x-3">
              <h3 className="font-medium text-gray-900">{group.questions[0].text}</h3>
              <span className="text-sm text-gray-500">
                {t('asked', { count: group.count, time: formatChatTime(group.lastAskedAt) })}
              </span>
            </div>
            <ul className="space-y-1">
              {group.questions.map((question, index) => (
                <li key={`${question.conversationId}-${index}`}>
                  <button
                    onClick={() => setOpenId(question.conversationId)}
                    className="text-left text-sm text-indigo-700 hover:underline"
                  >
                    {formatChatTime(question.askedAt)} · {question.text}
                  </button>
                </li>
              ))}
            </ul>
            {group.count > group.questions.length && (
              <p className="text-xs text-gray-500">{t('newestShown', { count: group.questions.length })}</p>
            )}
          </div>
        </Card>
      ))}

      {openId && (
        <ConversationModal
          key={openId}
          id={openId}
          getToken={getToken}
          onError={onError}
          onClose={close}
          onDeleted={deleted}
        />
      )}
    </div>
  );
}
