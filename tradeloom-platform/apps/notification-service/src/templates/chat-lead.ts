import { BRAND_NAME } from '@tradeloom/brand';
import type { EmailData } from '@app/shared';
import type { Shop } from '../shop.service';
import type { EmailText, EmailValues } from './text-format';

// The chat's lead email (docs/design/chatbot.md § 9): to the shop's hand-off address when
// a visitor sends the contact form. Swedish like the shop's other default texts; the shop
// changes it in Settings → Emails.

export const CHAT_LEAD_ALERT_TEXT: EmailText = {
  subject: 'Ny kontaktförfrågan från chatten – {lead_name}',
  body: `{lead_name} vill bli kontaktad.

**{lead_contact}**

Frågan: {question}

## Samtalet i chatten

{conversation}

Se förfrågan i ${BRAND_NAME}: {lead_link}`,
};

// The visitor's copy (docs/design/chatbot.md § 8), when the shop switched it on. It repeats
// nothing the visitor typed (anyone can enter someone else's address) and says what to do
// if they never wrote. The shop's details are in the footer.
export const CHAT_LEAD_RECEIVED_TEXT: EmailText = {
  subject: 'Vi har tagit emot ditt meddelande – {shop_name}',
  body: `Hej!

Tack för att du kontaktade oss via chatten på vår webbplats. Vi har tagit emot ditt meddelande och hör av oss så snart vi kan.

Har du inte skrivit till oss kan du bortse från det här mejlet.

Hälsningar
{shop_name}`,
};

export const chatLeadReceivedValues = (shop: Shop): EmailValues => ({
  shop_name: shop.name,
});

// The booking confirmation (docs/design/chatbot.md step 5c): sent when the shop confirms a
// booking request on the Leads screen and ticks the email. The shop's words only (the time,
// its note): the address was typed by a visitor, so nothing they wrote goes in it.
export const CHAT_BOOKING_CONFIRMED_TEXT: EmailText = {
  subject: 'Din bokning är bekräftad – {shop_name}',
  body: `Hej!

Tack för att du hörde av dig via chatten. Vi har bokat in dig:

**{booked_time}**

{shop_note}

{shop_address}

Passar tiden inte längre? Svara på det här mejlet så hittar vi en ny. Har du inte bett om en tid kan du bortse från mejlet.

Hälsningar
{shop_name}`,
};

export const chatBookingConfirmedValues = (
  shop: Shop,
  booking: EmailData['chat_booking_confirmed'],
): EmailValues => ({
  booked_time: booking.bookedTime.trim(),
  shop_note: booking.note?.trim() ?? '',
  shop_address: booking.address ?? shop.address ?? '',
  shop_name: shop.name,
});

// The visitor's and the bot's lines, as the shop reads them
const SPEAKERS = { user: 'Besökare', assistant: 'Chatten' } as const;
// A long conversation is cut at the start: the latest messages explain the question
const CONVERSATION_LINES = 20;

export const chatLeadValues = (
  shop: Shop,
  lead: EmailData['chat_lead_alert'],
  appUrl: string,
): EmailValues => ({
  lead_name: lead.name.trim(),
  lead_contact: [lead.email, lead.phone].filter(Boolean).join(', '),
  // A booking request's time goes with the question, so a shop's own text shows it too
  question: [
    lead.question.trim(),
    lead.preferredTime?.trim()
      ? `Tid som passar besökaren: ${lead.preferredTime.trim()}`
      : null,
    lead.location?.trim() ? `Butik: ${lead.location.trim()}` : null,
  ]
    .filter(Boolean)
    .join('\n'),
  conversation:
    lead.conversation
      .slice(-CONVERSATION_LINES)
      .map(
        (message) =>
          `${SPEAKERS[message.role]}: ${replyAsText(message.text).replace(/\s+/g, ' ').trim()}`,
      )
      .join('\n') || '–',
  // The lead itself on the Leads screen; the list for a job queued before the id was sent
  lead_link: lead.leadId
    ? `${appUrl}/chat/leads?lead=${encodeURIComponent(lead.leadId)}`
    : `${appUrl}/chat/leads`,
  shop_name: shop.name,
});

/**
 * A chat message as an email's plain text: the bot writes links as [words](address) and
 * prices in **bold** for the widget (chatbot.md § 11), the email shows "words (address)"
 */
export function replyAsText(text: string): string {
  return text
    .replace(/\[([^\]\n]{1,200})\]\((https?:\/\/[^\s)]+)\)/g, '$1 ($2)')
    .replace(/\*\*([^*\n]+?)\*\*/g, '$1');
}
