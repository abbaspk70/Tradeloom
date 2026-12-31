import type { ChatLeadResponse, ConfirmChatBookingDto } from '@tradeloom/contracts';
import { z } from 'zod';

// Confirm booking (docs/design/chatbot.md step 5c) on the one form pattern (ui-rules.md → 5):
// the form's schema with its messages, its first values from the lead, and the request.
// Pure, tested.

export interface BookingFormMessages {
  timeMissing: string;
  timeTooLong: string;
  locationMissing: string;
  noteTooLong: string;
}

/** The limits ConfirmChatBookingSchema checks */
export const BOOKING_TIME_MAX = 200;
export const BOOKING_NOTE_MAX = 1000;

/** `several`: the shop has more than one location, so the visitor's must be chosen */
export const bookingFormSchema = (messages: BookingFormMessages, several: boolean) =>
  z.object({
    time: z.string().trim().min(1, messages.timeMissing).max(BOOKING_TIME_MAX, messages.timeTooLong),
    locationId: several ? z.string().min(1, messages.locationMissing) : z.string(),
    emailVisitor: z.boolean(),
    note: z.string().trim().max(BOOKING_NOTE_MAX, messages.noteTooLong),
  });
export type BookingForm = z.infer<ReturnType<typeof bookingFormSchema>>;

/** The agreed time starts as the booked one, else the time the visitor asked for; the email is on when there is an address */
export const bookingDefaults = (lead: Pick<ChatLeadResponse, 'bookedTime' | 'preferredTime' | 'locationId' | 'email'>): BookingForm => ({
  time: lead.bookedTime ?? lead.preferredTime ?? '',
  locationId: lead.locationId ?? '',
  emailVisitor: lead.email !== null,
  note: '',
});

/** The note goes only with the email; the location only when the shop has several to choose from */
export function toBookingRequest(form: BookingForm, several: boolean): ConfirmChatBookingDto {
  const note = form.emailVisitor ? form.note.trim() : '';
  return {
    time: form.time.trim(),
    note: note || null,
    emailVisitor: form.emailVisitor,
    ...(several && form.locationId && { locationId: form.locationId }),
  };
}
