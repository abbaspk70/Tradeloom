'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'use-intl';
import { chatApi } from '@/lib/api';
import { Modal } from '@/components/legacy';
import { ConversationMessages, formatChatTime } from './ConversationMessages';
import { LEAD_STATUS_COLORS } from './chat-lead';
import { useLeadLabels } from './use-lead-labels';
import type { ChatConversation } from '@/types';

interface ConversationModalProps {
  id: string;
  getToken: () => string | null;
  onError: (message: string) => void;
  onClose: () => void;
  onDeleted: () => void;
}

const message = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);

/** One conversation on the shop's website: its messages, whether the bot handed off, the contact form sent. */
export function ConversationModal({ id, getToken, onError, onClose, onDeleted }: ConversationModalProps) {
  const t = useTranslations('conversations.one');
  const tc = useTranslations('common');
  const labels = useLeadLabels();
  const [conversation, setConversation] = useState<ChatConversation | null>(null);
  const [deleting, setDeleting] = useState(false);

  // A visitor asked to be forgotten: everything they wrote goes, the month's numbers stay
  const remove = async () => {
    const token = getToken();
    if (!token || !confirm(conversation?.lead ? t('confirmDeleteWithLead') : t('confirmDelete'))) return;
    setDeleting(true);
    try {
      await chatApi.deleteConversation(token, id);
      onDeleted();
    } catch (err: unknown) {
      onError(message(err, t('deleteFailed')));
      setDeleting(false);
    }
  };

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    chatApi
      .getConversation(token, id)
      .then((loaded) => {
        if (!cancelled) setConversation(loaded);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        onError(message(err, t('loadFailed')));
        onClose();
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, id, onClose, onError, t]);

  return (
    <Modal isOpen onClose={onClose} title={t('title')} size="2xl">
      {!conversation ? (
        <p className="text-sm text-gray-500">{tc('loading')}</p>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-500">
            <span>{t('started', { time: formatChatTime(conversation.createdAt) })}</span>
            <span>· {t('fromVisitor', { count: conversation.messageCount })}</span>
            {conversation.notAnsweredCount > 0 && (
              <span className="text-amber-700">· {t('notAnswered', { count: conversation.notAnsweredCount })}</span>
            )}
            {conversation.handedOff && <span>· {t('formShown', { reason: labels.reason(conversation.handOffReason) })}</span>}
          </div>

          {conversation.lead && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm">
              <span>{t('sentFormAs')}</span>
              <span className="font-medium">{conversation.lead.name}</span>
              <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${LEAD_STATUS_COLORS[conversation.lead.status]}`}>
                {labels.status(conversation.lead.status)}
              </span>
              <Link href="/chat/leads" className="ml-auto text-indigo-700 hover:underline">
                {t('toLeads')}
              </Link>
            </div>
          )}

          <ConversationMessages messages={conversation.messages} empty={t('noMessages')} />

          <div className="flex items-center justify-between gap-4 border-t border-gray-200 pt-4">
            <p className="text-xs text-gray-500">
              {t('privacyNote')}
            </p>
            <button
              onClick={remove}
              disabled={deleting}
              className="shrink-0 px-3 py-1.5 text-sm rounded-md border border-red-300 text-red-700 hover:bg-red-50 disabled:opacity-50"
            >
              {deleting ? t('deleting') : t('delete')}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
