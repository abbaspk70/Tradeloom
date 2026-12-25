'use client';

import { useEffect, useState } from 'react';
import { chatApi } from '@/lib/api';
import { Button, Modal } from '@/components/ui';
import { LEAD_STATUS_COLORS, LEAD_STATUS_LABELS, leadContactLinks, leadReason } from './chat-lead';
import type { ChatLead, ChatLeadStatus } from '@/types';

interface LeadModalProps {
  id: string;
  getToken: () => string | null;
  onError: (message: string) => void;
  onClose: () => void;
  // After a status change, so the list and the sidebar's count show it
  onChanged: () => void;
}

const message = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);
const formatTime = (iso: string) => new Date(iso).toLocaleString('sv-SE', { dateStyle: 'short', timeStyle: 'short' });
// The buttons each status offers: forward, and back for a mistake
const NEXT_STATUSES: Record<ChatLeadStatus, ChatLeadStatus[]> = {
  new: ['contacted', 'closed'],
  contacted: ['closed', 'new'],
  closed: ['new'],
};
const ACTION_LABELS: Record<ChatLeadStatus, string> = {
  new: 'Mark as new',
  contacted: 'Mark as contacted',
  closed: 'Mark as closed',
};

/** One lead: who to answer and how, what they asked, the conversation it came from, its status. */
export function LeadModal({ id, getToken, onError, onClose, onChanged }: LeadModalProps) {
  const [lead, setLead] = useState<ChatLead | null>(null);
  const [saving, setSaving] = useState<ChatLeadStatus | null>(null);

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    chatApi
      .getLead(token, id)
      .then((loaded) => {
        if (!cancelled) setLead(loaded);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        onError(message(err, 'Failed to load the lead'));
        onClose();
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, id, onClose, onError]);

  const setStatus = async (status: ChatLeadStatus) => {
    const token = getToken();
    if (!token) return;
    setSaving(status);
    try {
      setLead(await chatApi.updateLead(token, id, { status }));
      onChanged();
    } catch (err: unknown) {
      onError(message(err, 'Failed to change the status'));
    } finally {
      setSaving(null);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={lead ? lead.name : 'Lead'} size="2xl">
      {!lead ? (
        <p className="text-sm text-gray-500">Loading…</p>
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-3">
            <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${LEAD_STATUS_COLORS[lead.status]}`}>
              {LEAD_STATUS_LABELS[lead.status]}
            </span>
            <span className="text-sm text-gray-500">Sent {formatTime(lead.createdAt)}</span>
            {lead.statusChangedAt && (
              <span className="text-sm text-gray-500">
                · changed {formatTime(lead.statusChangedAt)}
                {lead.statusChangedByName && ` by ${lead.statusChangedByName}`}
              </span>
            )}
          </div>

          <dl className="grid grid-cols-[8rem_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-gray-500">Contact</dt>
            <dd className="flex flex-wrap gap-x-4">
              {leadContactLinks(lead).map((link) => (
                <a key={link.href} href={link.href} className="text-indigo-700 hover:underline">
                  {link.label}
                </a>
              ))}
            </dd>
            <dt className="text-gray-500">Question</dt>
            <dd className="whitespace-pre-wrap">{lead.question}</dd>
            <dt className="text-gray-500">Why the form</dt>
            <dd>{leadReason(lead.reason)}</dd>
          </dl>

          <div>
            <h3 className="text-sm font-medium text-gray-900 mb-2">The conversation</h3>
            {lead.messages.length === 0 ? (
              <p className="text-sm text-gray-500">No messages before the form.</p>
            ) : (
              <ol className="space-y-2 max-h-80 overflow-y-auto rounded-lg border border-gray-200 bg-gray-50 p-3">
                {lead.messages.map((m) => (
                  <li key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                    <div
                      className={`max-w-[80%] rounded-lg px-3 py-2 text-sm whitespace-pre-wrap ${
                        m.role === 'user' ? 'bg-indigo-600 text-white' : 'bg-white border border-gray-200 text-gray-800'
                      }`}
                    >
                      {m.text}
                      <div className={`mt-1 text-xs ${m.role === 'user' ? 'text-indigo-200' : 'text-gray-400'}`}>
                        {m.role === 'user' ? 'Visitor' : 'Bot'} · {formatTime(m.createdAt)}
                        {m.notAnswered && ' · not answered'}
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>

          <div className="flex flex-wrap justify-end gap-2 border-t border-gray-100 pt-4">
            {NEXT_STATUSES[lead.status].map((status) => (
              <Button
                key={status}
                variant={status === 'new' ? 'secondary' : 'primary'}
                isLoading={saving === status}
                disabled={saving !== null}
                onClick={() => setStatus(status)}
              >
                {ACTION_LABELS[status]}
              </Button>
            ))}
          </div>
        </div>
      )}
    </Modal>
  );
}
