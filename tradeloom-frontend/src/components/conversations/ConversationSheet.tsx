'use client';

import { ArrowRight, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { ConversationMessages, formatChatTime } from '@/components/chat/ConversationMessages';
import { useLeadLabels } from '@/components/chat/use-lead-labels';
import { LeadStatusBadge } from '@/components/leads/LeadStatusBadge';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/toast';
import { useLocaleTag } from '@/i18n/use-locale-tag';
import { useConversation, useDeleteConversation } from './use-conversations';

interface ConversationSheetProps {
  /** The open conversation (`?conversation=`), '' when none */
  id: string;
  onClose: () => void;
}

/**
 * One conversation on the shop's website beside a list (Conversations, Unanswered questions):
 * its messages, whether the bot handed off, the contact form sent, and Delete for a visitor's
 * privacy request (an AlertDialog on the sheet, ui-rules.md → 8)
 */
export function ConversationSheet({ id, onClose }: ConversationSheetProps) {
  const t = useTranslations('conversations.one');
  return (
    <Sheet open={id !== ''} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="sm:max-w-xl">
        {id ? <ConversationDetails key={id} id={id} onDeleted={onClose} /> : <SheetTitle className="sr-only">{t('title')}</SheetTitle>}
      </SheetContent>
    </Sheet>
  );
}

function ConversationDetails({ id, onDeleted }: { id: string; onDeleted: () => void }) {
  const t = useTranslations('conversations.one');
  const tc = useTranslations('conversations');
  const labels = useLeadLabels();
  const locale = useLocaleTag();
  const conversation = useConversation(id);
  const remove = useDeleteConversation();
  const [confirming, setConfirming] = useState(false);

  if (conversation.isPending || conversation.isError) {
    return (
      <>
        <SheetHeader>
          <SheetTitle>{t('title')}</SheetTitle>
          <SheetDescription>{conversation.isPending ? t('loading') : t('loadFailed')}</SheetDescription>
        </SheetHeader>
        {conversation.isPending ? (
          <div className="flex flex-col gap-3" aria-hidden="true">
            <Skeleton className="h-10" />
            <Skeleton className="h-64" />
          </div>
        ) : (
          <Button variant="outline" className="w-fit" onClick={() => void conversation.refetch()}>
            {tc('tryAgain')}
          </Button>
        )}
      </>
    );
  }

  const data = conversation.data;
  const deleteIt = () =>
    remove.mutate(id, {
      onSuccess: () => {
        setConfirming(false);
        toast.success(t('deleted'));
        onDeleted();
      },
      onError: (error) => toast.error(error instanceof Error ? error.message : t('deleteFailed')),
    });

  return (
    <>
      <SheetHeader>
        <SheetTitle>{t('title')}</SheetTitle>
        <SheetDescription>
          {t('started', { time: formatChatTime(data.createdAt, locale) })}, {t('fromVisitor', { count: data.messageCount })}
        </SheetDescription>
        {(data.notAnsweredCount > 0 || data.handedOff) && (
          <div className="flex flex-wrap gap-2 pt-1">
            {data.notAnsweredCount > 0 && <Badge tone="attention">{t('notAnswered', { count: data.notAnsweredCount })}</Badge>}
            {data.handedOff && <Badge tone="accent">{t('formShown', { reason: labels.reason(data.handOffReason) })}</Badge>}
          </div>
        )}
      </SheetHeader>

      {data.lead && (
        <div className="flex flex-col gap-2 rounded-lg border border-border px-3 py-2 text-sm sm:flex-row sm:items-center">
          <span className="flex flex-wrap items-center gap-2">
            {t('sentForm', { name: data.lead.name })}
            <LeadStatusBadge status={data.lead.status} />
          </span>
          <Link
            href={`/chat/leads?status=all&lead=${encodeURIComponent(data.lead.id)}`}
            className="inline-flex shrink-0 items-center gap-1 font-medium whitespace-nowrap text-accent-foreground underline-offset-4 hover:underline sm:ml-auto"
          >
            {t('openLead')}
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </div>
      )}

      <section aria-labelledby="conversation-messages" className="flex flex-col gap-2">
        <h3 id="conversation-messages" className="text-sm font-medium">
          {t('conversation')}
        </h3>
        <ConversationMessages messages={data.messages} empty={t('noMessages')} />
      </section>

      <div className="mt-auto flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-muted-foreground">{t('privacyNote')}</p>
        <AlertDialog open={confirming} onOpenChange={setConfirming}>
          <AlertDialogTrigger asChild>
            <Button variant="outline" className="shrink-0 text-destructive">
              <Trash2 aria-hidden="true" />
              {t('delete')}
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t('confirmTitle')}</AlertDialogTitle>
              <AlertDialogDescription>{data.lead ? t('confirmTextWithLead', { name: data.lead.name }) : t('confirmText')}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={remove.isPending}>{t('cancel')}</AlertDialogCancel>
              <AlertDialogAction
                destructive
                disabled={remove.isPending}
                onClick={(event) => {
                  // Closes when the delete is done, not on the click
                  event.preventDefault();
                  deleteIt();
                }}
              >
                {t('delete')}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </>
  );
}
