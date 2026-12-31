'use client';

import type { ChatUnanswered } from '@/types';
import { CheckCircle2 } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'use-intl';
import { formatChatTime } from '@/components/chat/ConversationMessages';
import { ConversationSheet } from '@/components/conversations/ConversationSheet';
import { useViewer } from '@/components/frame/use-frame-data';
import { Page } from '@/components/frame/Page';
import { useUnansweredQuestions } from '@/components/home/use-home-data';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { useLocaleTag } from '@/i18n/use-locale-tag';
import { useListState } from '@/lib/use-list-state';

// Only the open conversation is in the address: the groups are one short list, most asked first
const UNANSWERED_LIST = { conversation: { default: '', opens: true } } as const;

type UnansweredGroup = ChatUnanswered['groups'][number];

/**
 * Obesvarade frågor (docs/design/chatbot.md, the shop's screens; dashboard-redesign.md step 4d):
 * what the bot could not answer, similar questions together; each opens its conversation beside
 * the list.
 */
export function UnansweredScreen() {
  const t = useTranslations('unanswered');
  const viewer = useViewer();
  const unanswered = useUnansweredQuestions(viewer);
  const { state, change, href } = useListState(UNANSWERED_LIST);
  const result = unanswered.data;

  const actions = (
    <Button variant="outline" asChild>
      <Link href="/chat?tab=knowledge">{t('addAnswer')}</Link>
    </Button>
  );

  return (
    <Page title={t('title')} description={t('description')} actions={actions}>
      {unanswered.isError && !result ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg bg-destructive-soft px-4 py-3 text-sm text-destructive">
          {t('loadFailed')}
          <Button size="sm" variant="outline" onClick={() => void unanswered.refetch()}>
            {t('tryAgain')}
          </Button>
        </div>
      ) : !result ? (
        <div className="flex flex-col gap-3" aria-hidden="true">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
      ) : result.groups.length === 0 ? (
        <EmptyState icon={CheckCircle2} title={t('allAnswered')}>
          {t('allAnsweredText')}
        </EmptyState>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {t('summary', { questions: result.questions, groups: result.groups.length })} {t('addMissing')}
          </p>
          <ul className="flex flex-col gap-3">
            {result.groups.map((group) => (
              <li key={`${group.lastAskedAt}-${group.questions[0]?.conversationId ?? ''}`}>
                <GroupCard group={group} openHref={(conversationId) => href({ conversation: conversationId })} />
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">{t('kept')}</p>
        </>
      )}
      <ConversationSheet id={state.conversation} onClose={() => change({ conversation: '' })} />
    </Page>
  );
}

function GroupCard({ group, openHref }: { group: UnansweredGroup; openHref: (conversationId: string) => string }) {
  const t = useTranslations('unanswered');
  const locale = useLocaleTag();
  return (
    <Card className="gap-3">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
        <h2 className="font-medium text-foreground">{group.questions[0]?.text}</h2>
        <span className="shrink-0 text-sm text-muted-foreground">{t('asked', { count: group.count, time: formatChatTime(group.lastAskedAt, locale) })}</span>
      </div>
      <ul className="flex flex-col gap-1 text-sm">
        {group.questions.map((question, index) => (
          <li key={`${question.conversationId}-${index}`} className="flex gap-3">
            <span className="shrink-0 whitespace-nowrap text-muted-foreground tabular-nums">{formatChatTime(question.askedAt, locale)}</span>
            <Link href={openHref(question.conversationId)} scroll={false} className="text-accent-foreground underline-offset-4 hover:underline">
              {question.text}
            </Link>
          </li>
        ))}
      </ul>
      {group.count > group.questions.length && <p className="text-xs text-muted-foreground">{t('newestShown', { count: group.questions.length })}</p>}
    </Card>
  );
}
