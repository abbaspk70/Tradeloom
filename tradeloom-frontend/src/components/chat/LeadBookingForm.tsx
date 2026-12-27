'use client';

import { useState } from 'react';
import { chatApi } from '@/lib/api';
import { Button } from '@/components/ui';
import { ChatField as Field, chatInputClass as inputClass } from './ChatField';
import type { ChatLead, ShopLocation } from '@/types';

interface LeadBookingFormProps {
  lead: ChatLead;
  locations: ShopLocation[];
  getToken: () => string | null;
  onError: (message: string) => void;
  onCancel: () => void;
  onBooked: (lead: ChatLead, emailed: boolean) => void;
}

/**
 * Confirm booking (docs/design/chatbot.md step 5c): the time agreed with the visitor, in the
 * shop's words, and optionally the visitor's confirmation email with a note. Nothing the
 * visitor wrote goes into the email; its text is the shop's (Settings → Emails).
 */
export function LeadBookingForm({ lead, locations, getToken, onError, onCancel, onBooked }: LeadBookingFormProps) {
  const [time, setTime] = useState(lead.bookedTime ?? lead.preferredTime ?? '');
  const [note, setNote] = useState('');
  // Asked only with several locations; its address goes into the email
  const several = locations.length > 1;
  const [locationId, setLocationId] = useState(lead.locationId ?? '');
  const [emailVisitor, setEmailVisitor] = useState(lead.email !== null);
  const [saving, setSaving] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const token = getToken();
    if (!token || !time.trim() || (several && !locationId)) return;
    setSaving(true);
    try {
      const booked = await chatApi.bookLead(token, lead.id, {
        time,
        note: note || null,
        emailVisitor,
        ...(several && { locationId }),
      });
      onBooked(booked, emailVisitor);
    } catch (err: unknown) {
      onError(err instanceof Error ? err.message : 'Failed to confirm the booking');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3 rounded-md border border-green-200 bg-green-50 p-4">
      <Field label="Booked time" hint="As the visitor should read it, e.g. Thursday 14 January at 10:00">
        <input
          className={inputClass}
          value={time}
          maxLength={200}
          required
          autoFocus
          onChange={(e) => setTime(e.target.value)}
          placeholder="Torsdag 14 januari kl. 10.00"
        />
      </Field>
      {several && (
        <Field label="Location" hint="Where the visitor comes; its address is in the email">
          <select className={inputClass} value={locationId} required onChange={(e) => setLocationId(e.target.value)}>
            <option value="">Choose a location</option>
            {locations.map((location) => (
              <option key={location.id} value={location.id}>
                {location.name}
                {!location.isActive && ' (not on the website)'}
              </option>
            ))}
          </select>
        </Field>
      )}
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-0.5"
          checked={emailVisitor}
          disabled={lead.email === null}
          onChange={(e) => setEmailVisitor(e.target.checked)}
        />
        <span className="text-gray-700">
          {lead.email === null ? (
            'No email address: tell the visitor by phone'
          ) : (
            <>
              Email the visitor a confirmation <span className="text-gray-500">({lead.email}; the text is in Settings → Emails)</span>
            </>
          )}
        </span>
      </label>
      {emailVisitor && (
        <Field label="Note to the visitor (optional)" hint="Goes into the email, e.g. what to bring">
          <textarea className={inputClass} rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" isLoading={saving} disabled={saving || !time.trim() || (several && !locationId)}>
          {emailVisitor ? 'Confirm and email' : 'Confirm booking'}
        </Button>
      </div>
    </form>
  );
}
