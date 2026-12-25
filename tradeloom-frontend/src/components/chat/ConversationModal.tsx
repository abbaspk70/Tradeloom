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
}

const message = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);

/** One conversation on the shop's website: its messages, whether the bot handed off, the contact form sent. */
export function ConversationModal({ id, getToken, onError, onClose }: ConversationModalProps) {
  const [conversation, setConversation] = useState<ChatConversation | null>(null);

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
        </div>
      )}
    </Modal>
  );
}
