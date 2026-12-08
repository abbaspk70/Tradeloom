import type { TradeInStatusEmailData } from '@app/shared';
import type { Shop } from '../shop.service';
import type { EmailText, EmailValues } from './text-format';
import { customerValues, money } from './trade-in-request';

// Default texts of emails 3–6 (docs/design/emails.md → Texts), sent when the shop sets
// a request's status with "Notify the customer". Swedish only so far; the shop
// changes them in Settings → Emails.

const QUESTIONS =
  'Har du frågor? Svara på det här mejlet och ange förfrågan #{number}.';

/** Email 3: the device has arrived */
export const DEVICE_ARRIVED_TEXT: EmailText = {
  subject: 'Din telefon har kommit fram – förfrågan #{number}',
  body: `Hej {first_name}!

Vi har tagit emot {device_names}. Nu kontrollerar vi skicket och hör av oss med slutpriset, oftast inom 2 arbetsdagar.

${QUESTIONS}`,
};

/** Email 4a: the final price is the offer (or more) */
export const FINAL_PRICE_CONFIRMED_TEXT: EmailText = {
  subject: 'Slutpriset är bekräftat – förfrågan #{number}',
  body: `Hej {first_name}!

Vi har kontrollerat din telefon och skicket stämmer.

**Slutpris: {final_total}**

Vi betalar ut via {payout_method} inom 2 arbetsdagar.

${QUESTIONS}`,
};

/** Email 4b: the final price is lower than the offer; the customer answers by email */
export const FINAL_PRICE_LOWER_TEXT: EmailText = {
  subject: 'Nytt pris för din förfrågan #{number}',
  body: `Hej {first_name}!

Vi har kontrollerat din telefon och skicket skiljer sig från svaren i förfrågan:

{price_changes}

{customer_note}

**Nytt pris totalt: {final_total}**

Prisförslaget var {offer_total}.

Svara på det här mejlet och berätta om du godtar priset. Godtar du det betalar vi ut via {payout_method} inom 2 arbetsdagar. Godtar du det inte får du tillbaka telefonen: hämta den kostnadsfritt i butiken, eller köp en returfraktsedel och skicka den till oss så skickar vi telefonen med den.`,
};

/** Email 5: paid */
export const PAID_TEXT: EmailText = {
  subject: 'Vi har betalat ut {final_total} – förfrågan #{number}',
  body: `Hej {first_name}!

Vi har betalat ut {final_total} via {payout_method}. {payout_info}

Tack för att du sålde till {shop_name}!`,
};

/** Email 6a: sent back with the customer's own return label */
export const RETURNED_POST_TEXT: EmailText = {
  subject: 'Din telefon är på väg tillbaka – förfrågan #{number}',
  body: `Hej {first_name}!

Vi har skickat tillbaka {device_names} med returfraktsedeln du skickade.

${QUESTIONS}`,
};

/** Email 6b: ready to collect in the shop, free */
export const RETURNED_PICKUP_TEXT: EmailText = {
  subject: 'Din telefon finns att hämta – förfrågan #{number}',
  body: `Hej {first_name}!

Du kan hämta {device_names} kostnadsfritt i butiken:

{shop_address}

Ange förfrågan #{number} när du kommer.`,
};

const PAYOUT_INFO: Record<TradeInStatusEmailData['payoutMethod'], string> = {
  swish: '',
  bank_transfer:
    'Beroende på din bank kan det ta 1–2 bankdagar innan pengarna syns.',
  store_credit: 'Ditt tillgodokvitto kommer i ett separat mejl från butiken.',
};

/** Every status email's placeholders; a kind's text uses only its own (EMAIL_PLACEHOLDERS) */
export function statusValues(
  shop: Shop,
  request: TradeInStatusEmailData,
): EmailValues {
  return {
    ...customerValues(shop, request),
    final_total:
      request.finalTotal === null ? '' : money(shop, request.finalTotal),
    price_changes: request.devices
      .map(
        (device) =>
          `${device.name}${device.storage ? `, ${device.storage}` : ''}: ${money(shop, device.offer)} → ${device.finalPrice === null ? '–' : money(shop, device.finalPrice)}`,
      )
      .join('\n'),
    customer_note: request.customerNote?.trim() ?? '',
    payout_info: PAYOUT_INFO[request.payoutMethod],
    shop_address: shop.address ?? '',
  };
}
