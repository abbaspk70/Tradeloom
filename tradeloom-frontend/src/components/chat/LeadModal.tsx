'use client';

import { useTranslations } from 'use-intl';

import { useEffect, useState } from 'react';
import { chatApi } from '@/lib/api';
import { Button, Modal } from '@/components/legacy';
import { ConversationMessages, formatChatTime as formatTime } from './ConversationMessages';
import { LeadBookingForm } from './LeadBookingForm';
import { LEAD_STATUS_COLORS, leadContactLinks, locationName } from './chat-lead';
import { useLeadLabels } from './use-lead-labels';
import type { ChatLead, ChatLeadStatus, ShopLocation } from '@/types';

interface LeadModalProps {
  id: string;
  // The shop's locations: the lead's is shown, and Confirm booking asks which when there are several
  locations: ShopLocation[];
  getToken: () => string | null;
  onError: (message: string) => void;
  onClose: () => void;
  // After a status change, so the list and the sidebar's count show it
  onChanged: () => void;
}

const message = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);
// The buttons each status offers: forward, and back for a mistake. Booked is set only by
// Confirm booking, which asks for the time
type SettableStatus = Exclude<ChatLeadStatus, 'booked'>;
const NEXT_STATUSES: Record<ChatLeadStatus, SettableStatus[]> = {
  new: ['contacted', 'closed'],
  contacted: ['closed', 'new'],
  booked: ['closed', 'new'],
  closed: ['new'],
};

/** One lead: who to answer and how, what they asked, the conversation it came from, its status. */
export function LeadModal({ id, locations, getToken, onError, onClose, onChanged }: LeadModalProps) {
  const t = useTranslations('leads');
  const tc = useTranslations('common');
  const labels = useLeadLabels();
  const [lead, setLead] = useState<ChatLead | null>(null);
  const [saving, setSaving] = useState<ChatLeadStatus | null>(null);
  const [booking, setBooking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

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
        onError(message(err, t('loadOneFailed')));
        onClose();
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, id, onClose, onError, t]);

  const setStatus = async (status: SettableStatus) => {
    const token = getToken();
    if (!token) return;
    setNotice(null);
    setSaving(status);
    try {
      setLead(await chatApi.updateLead(token, id, { status }));
      onChanged();
    } catch (err: unknown) {
      onError(message(err, t('statusFailed')));
    } finally {
      setSaving(null);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={lead ? lead.name : t('lead')} size="2xl">
      {!lead ? (
        <p className="text-sm text-gray-500">{tc('loading')}</p>
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-3">
            <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${LEAD_STATUS_COLORS[lead.status]}`}>
              {labels.status(lead.status)}
            </span>
            <span className="text-sm text-gray-500">{t('sentAt', { time: formatTime(lead.createdAt) })}</span>
            {lead.statusChangedAt && (
              <span className="text-sm text-gray-500">
                {lead.statusChangedByName
                  ? t('changedAtBy', { time: formatTime(lead.statusChangedAt), name: lead.statusChangedByName })
                  : t('changedAt', { time: formatTime(lead.statusChangedAt) })}
              </span>
            )}
          </div>

          <dl className="grid grid-cols-[8rem_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-gray-500">{t('contact')}</dt>
            <dd className="flex flex-wrap gap-x-4">
              {leadContactLinks(lead).map((link) => (
                <a key={link.href} href={link.href} className="text-indigo-700 hover:underline">
                  {link.label}
                </a>
              ))}
            </dd>
            <dt className="text-gray-500">{t('question')}</dt>
            <dd className="whitespace-pre-wrap">{lead.question}</dd>
            {lead.preferredTime && (
              <>
                <dt className="text-gray-500">{t('timeThatSuits')}</dt>
                <dd className="whitespace-pre-wrap">
                  {lead.preferredTime}
                  {!lead.bookedTime && ` ${t('askedNotBooked')}`}
                </dd>
              </>
            )}
            {lead.bookedTime && (
              <>
                <dt className="text-gray-500">{t('bookedTimeLabel')}</dt>
                <dd className="whitespace-pre-wrap font-medium text-green-800">
                  {lead.bookedTime}
                  {lead.bookedAt && <span className="font-normal text-gray-500"> {t('confirmedAt', { time: formatTime(lead.bookedAt) })}</span>}
                </dd>
              </>
            )}
            {locations.length > 1 && (
              <>
                <dt className="text-gray-500">{tc('location')}</dt>
                <dd>{locationName(locations, lead.locationId) ?? tc('notChosen')}</dd>
              </>
            )}
            <dt className="text-gray-500">{t('whyForm')}</dt>
            <dd>{labels.reason(lead.reason)}</dd>
          </dl>

          <div>
            <h3 className="text-sm font-medium text-gray-900 mb-2">{t('conversation')}</h3>
            <ConversationMessages messages={lead.messages} empty={t('noMessages')} />
          </div>

          {notice && <p className="rounded-md bg-green-50 px-3 py-2 text-sm text-green-800">{notice}</p>}
          {booking && (
            <LeadBookingForm
              lead={lead}
              locations={locations}
              getToken={getToken}
              onError={onError}
              onCancel={() => setBooking(false)}
              onBooked={(booked, emailed) => {
                setLead(booked);
                setBooking(false);
                setNotice(emailed ? t('bookedEmailed') : t('booked'));
                onChanged();
              }}
            />
          )}
          <div className="flex flex-wrap justify-end gap-2 border-t border-gray-100 pt-4">
            {lead.status !== 'closed' && !booking && (
              <Button variant="secondary" disabled={saving !== null} onClick={() => { setNotice(null); setBooking(true); }}>
                {lead.status === 'booked' ? t('changeBooking') : t('confirmBooking')}
              </Button>
            )}
            {NEXT_STATUSES[lead.status].map((status) => (
              <Button
                key={status}
                variant={status === 'new' ? 'secondary' : 'primary'}
                isLoading={saving === status}
                disabled={saving !== null}
                onClick={() => setStatus(status)}
              >
                {t(`markAs.${status}`)}
              </Button>
            ))}
          </div>
        </div>
      )}
    </Modal>
  );
}
