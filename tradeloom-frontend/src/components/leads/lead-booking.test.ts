import { ConfirmChatBookingSchema } from '@tradeloom/contracts';
import { describe, expect, it } from 'vitest';
import { bookingDefaults, bookingFormSchema, toBookingRequest } from './lead-booking';

const MESSAGES = { timeMissing: 'time', timeTooLong: 'long', locationMissing: 'location', noteTooLong: 'note' };
const LOCATION = '0b6f3f0e-8a4c-4d5e-9f3a-2c1b0a9d8e7f';
const lead = { bookedTime: null, preferredTime: 'Fredag efter 15', locationId: null, email: 'sara@example.test' };

describe('Confirm booking', () => {
  it('starts from the time the visitor asked for, the booked one once there is one', () => {
    expect(bookingDefaults(lead)).toEqual({ time: 'Fredag efter 15', locationId: '', emailVisitor: true, note: '' });
    expect(bookingDefaults({ ...lead, bookedTime: 'Fredag 9 jan kl. 15', email: null })).toMatchObject({ time: 'Fredag 9 jan kl. 15', emailVisitor: false });
  });

  it('asks for a time, and for the location only when the shop has several', () => {
    const empty = { time: ' ', locationId: '', emailVisitor: false, note: '' };
    expect(bookingFormSchema(MESSAGES, false).safeParse(empty).error?.issues.map((issue) => issue.message)).toEqual(['time']);
    expect(bookingFormSchema(MESSAGES, true).safeParse(empty).error?.issues.map((issue) => issue.message)).toEqual(['time', 'location']);
  });

  it('sends the note only with the email and the location only with several, as the API checks it', () => {
    const form = { time: ' Fredag kl. 15 ', locationId: LOCATION, emailVisitor: true, note: ' Ta med laddaren ' };
    const withEmail = toBookingRequest(form, true);
    expect(withEmail).toEqual({ time: 'Fredag kl. 15', note: 'Ta med laddaren', emailVisitor: true, locationId: LOCATION });
    expect(ConfirmChatBookingSchema.parse(withEmail)).toEqual(withEmail);
    expect(toBookingRequest({ ...form, emailVisitor: false }, false)).toEqual({ time: 'Fredag kl. 15', note: null, emailVisitor: false });
  });
});
