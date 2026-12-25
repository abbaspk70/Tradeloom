'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { chatApi } from '@/lib/api';
import { Modal } from '@/components/ui';
import { ConversationMessages, formatChatTime } from './ConversationMessages';
import { LEAD_STATUS_COLORS, LEAD_STATUS_LABELS, leadReason } from './chat-lead';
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
  const [conversation, setConversation] = useState<ChatConversation | null>(null);
  const [deleting, setDeleting] = useState(false);

  // A visitor asked to be forgotten: everything they wrote goes, the month's numbers stay
  const remove = async () => {
    const token = getToken();
    const what = conversation?.lead ? 'its messages and the contact form' : 'its messages';
    if (!token || !confirm(`Delete this conversation with ${what}? This cannot be undone.`)) return;
    setDeleting(true);
    try {
      await chatApi.deleteConversation(token, id);
      onDeleted();
    } catch (err: unknown) {
      onError(message(err, 'Failed to delete the conversation'));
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
        onError(message(err, 'Failed to load the conversation'));
        onClose();
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, id, onClose, onError]);

  return (
    <Modal isOpen onClose={onClose} title="Conversation" size="2xl">
      {!conversation ? (
        <p className="text-sm text-gray-500">Loading…</p>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-500">
            <span>Started {formatChatTime(conversation.createdAt)}</span>
            <span>· {conversation.messageCount} from the visitor</span>
            {conversation.notAnsweredCount > 0 && (
              <span className="text-amber-700">· {conversation.notAnsweredCount} not answered</span>
            )}
            {conversation.handedOff && <span>· contact form shown: {leadReason(conversation.handOffReason)}</span>}
          </div>

          {conversation.lead && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm">
              <span>The visitor sent the contact form as</span>
              <span className="font-medium">{conversation.lead.name}</span>
              <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${LEAD_STATUS_COLORS[conversation.lead.status]}`}>
                {LEAD_STATUS_LABELS[conversation.lead.status]}
              </span>
              <Link href="/chat/leads" className="ml-auto text-indigo-700 hover:underline">
                Leads →
              </Link>
            </div>
          )}

          <ConversationMessages messages={conversation.messages} empty="No messages." />

          <div className="flex items-center justify-between gap-4 border-t border-gray-200 pt-4">
            <p className="text-xs text-gray-500">
              When a visitor asks to have their data removed, delete their conversations. The month’s statistics
              keep only numbers.
            </p>
            <button
              onClick={remove}
              disabled={deleting}
              className="shrink-0 px-3 py-1.5 text-sm rounded-md border border-red-300 text-red-700 hover:bg-red-50 disabled:opacity-50"
            >
              {deleting ? 'Deleting…' : 'Delete conversation'}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
