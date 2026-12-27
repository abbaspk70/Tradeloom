import {
  ConfirmChatBookingSchema,
  SaveChatSimpleServiceSchema,
  UpdateChatLeadSchema,
} from './chat.contracts';

describe('booking requests (docs/design/chatbot.md step 5c)', () => {
  it('sets booked only through Confirm booking, with a time', () => {
    expect(UpdateChatLeadSchema.safeParse({ status: 'booked' }).success).toBe(
      false,
    );
    expect(
      UpdateChatLeadSchema.safeParse({ status: 'contacted' }).success,
    ).toBe(true);
    expect(
      ConfirmChatBookingSchema.safeParse({ time: '  ', emailVisitor: false })
        .success,
    ).toBe(false);
    expect(
      ConfirmChatBookingSchema.parse({
        time: ' Torsdag 10.00 ',
        emailVisitor: true,
      }),
    ).toEqual({ time: 'Torsdag 10.00', emailVisitor: true });
  });

  it('takes a service’s booking link only as https', () => {
    expect(
      SaveChatSimpleServiceSchema.safeParse({
        name: 'A',
        bookingLink: 'http://boka.example',
      }).success,
    ).toBe(false);
    expect(
      SaveChatSimpleServiceSchema.safeParse({
        name: 'A',
        bookingLink: 'https://boka.example/a',
      }).success,
    ).toBe(true);
  });
});
