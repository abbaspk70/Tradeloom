import { BRAND_NAME } from '@tradeloom/brand';
import { formatMoney } from '@app/shared';
import type {
  EmailData,
  TradeInCustomerEmailData,
  TradeInRequestEmailData,
} from '@app/shared';
import type { Shop } from '../shop.service';
import type { EmailText, EmailValues } from './text-format';

// Default texts from docs/design/emails.md → Texts (drafts until the shop approves
// them); Swedish only so far. A shop changes them in Settings → Emails; its placeholders
// are EMAIL_PLACEHOLDERS in @tradeloom/contracts.

/** Email 1: to the customer when the request arrives */
export const REQUEST_RECEIVED_TEXT: EmailText = {
  subject: 'Vi har tagit emot din förfrågan #{number}',
  body: `Hej {first_name}!

Tack för att du vill sälja till oss. Här är din förfrågan:

{devices}

**Prisförslag totalt: {offer_total}**

Utbetalning: {payout_method}

## Så går du vidare

1. Vi skickar en förbetald fraktsedel till dig inom kort.
2. Säkerhetskopiera och återställ telefonen, logga ut från iCloud eller ditt Google-konto och stäng av Hitta min. Ta ur SIM-kort och minneskort.
3. Packa telefonen väl och lämna paketet hos ett ombud.

När telefonen har kommit fram kontrollerar vi den och bekräftar slutpriset. Prisförslaget bygger på dina svar; stämmer skicket får du det föreslagna priset.

Har du frågor? Svara på det här mejlet och ange förfrågan #{number}.`,
};

/** Email 2: to the shop when a request arrives; the details stay in Tradeloom */
export const REQUEST_ALERT_TEXT: EmailText = {
  subject: 'Ny inbytesförfrågan #{number} – {device_count}, {offer_total}',
  body: `{devices}

**Prisförslag totalt: {offer_total}**

Utbetalning: {payout_method}

Öppna förfrågan i ${BRAND_NAME}: {request_link}

Skicka fraktsedeln till kunden.`,
};

const PAYOUT_LABELS: Record<TradeInRequestEmailData['payoutMethod'], string> = {
  swish: 'Swish',
  bank_transfer: 'Banköverföring',
  store_credit: 'Tillgodo i butiken',
};

/** "Anna Svensson" → "Anna" */
export const firstName = (fullName: string): string =>
  fullName.trim().split(/\s+/)[0] || fullName;

export const money = (shop: Shop, amount: number) =>
  formatMoney(amount, shop.locale, shop.currency);

/** "iPhone 13", "iPhone 13 och iPhone 14", "A, B och C" */
const deviceNames = (request: TradeInRequestEmailData): string => {
  const names = request.devices.map((device) => device.name);
  return names.length > 1
    ? `${names.slice(0, -1).join(', ')} och ${names[names.length - 1]}`
    : (names[0] ?? '');
};

/** The placeholders every trade-in request email has */
export function requestValues(
  shop: Shop,
  request: TradeInRequestEmailData,
): EmailValues {
  const count = request.devices.length;
  return {
    number: String(request.number),
    devices: request.devices
      .map(
        (device) =>
          `${device.name}${device.storage ? `, ${device.storage}` : ''} – ${money(shop, device.offer)}`,
      )
      .join('\n'),
    device_names: deviceNames(request),
    device_count: `${count} ${count === 1 ? 'enhet' : 'enheter'}`,
    offer_total: money(shop, request.offerTotal),
    payout_method: PAYOUT_LABELS[request.payoutMethod],
    shop_name: shop.name,
  };
}

export const customerValues = (
  shop: Shop,
  request: TradeInCustomerEmailData,
): EmailValues => ({
  ...requestValues(shop, request),
  first_name: firstName(request.customerName),
  customer_name: request.customerName.trim(),
});

export const alertValues = (
  shop: Shop,
  request: EmailData['trade_in_request_alert'],
  appUrl: string,
): EmailValues => ({
  ...requestValues(shop, request),
  request_link: `${appUrl}/trade-in`,
});
