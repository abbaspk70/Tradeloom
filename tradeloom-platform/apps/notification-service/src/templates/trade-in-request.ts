import { formatMoney } from '@app/shared';
import type { EmailData, TradeInRequestEmailData } from '@app/shared';
import type { Shop } from '../shop.service';
import { renderBlocks, type Block, type RenderedEmail } from './blocks';

// Texts from docs/design/emails.md → Texts (drafts until the shop approves them); Swedish only so far.
// A shop with another language gets these until its texts exist.

const PAYOUT_LABELS: Record<TradeInRequestEmailData['payoutMethod'], string> = {
  swish: 'Swish',
  bank_transfer: 'Banköverföring',
  store_credit: 'Tillgodo i butiken',
};

/** "Anna Svensson" → "Anna" */
export const firstName = (fullName: string): string =>
  fullName.trim().split(/\s+/)[0] || fullName;

const money = (shop: Shop, amount: number) =>
  formatMoney(amount, shop.locale, shop.currency);

const deviceLines = (shop: Shop, request: TradeInRequestEmailData): string[] =>
  request.devices.map(
    (device) =>
      `${device.name}${device.storage ? `, ${device.storage}` : ''} – ${money(shop, device.offer)}`,
  );

const summary = (
  shop: Shop,
  request: TradeInRequestEmailData,
  totalLabel: string,
): Block[] => [
  { lines: deviceLines(shop, request) },
  { p: `${totalLabel}: ${money(shop, request.offerTotal)}`, bold: true },
  { p: `Utbetalning: ${PAYOUT_LABELS[request.payoutMethod]}` },
];

/** Email 1: to the customer when the request arrives */
export function requestReceived(
  shop: Shop,
  request: EmailData['trade_in_request_received'],
): RenderedEmail {
  return renderBlocks(
    shop,
    `Vi har tagit emot din förfrågan #${request.number}`,
    [
      { p: `Hej ${firstName(request.customerName)}!` },
      { p: 'Tack för att du vill sälja till oss. Här är din förfrågan:' },
      ...summary(shop, request, 'Prisförslag totalt'),
      { heading: 'Så går du vidare' },
      {
        steps: [
          'Vi skickar en förbetald fraktsedel till dig inom kort.',
          'Säkerhetskopiera och återställ telefonen, logga ut från iCloud eller ditt Google-konto och stäng av Hitta min. Ta ur SIM-kort och minneskort.',
          'Packa telefonen väl och lämna paketet hos ett ombud.',
        ],
      },
      {
        p: 'När telefonen har kommit fram kontrollerar vi den och bekräftar slutpriset. Prisförslaget bygger på dina svar; stämmer skicket får du det föreslagna priset.',
      },
      {
        p: `Har du frågor? Svara på det här mejlet och ange förfrågan #${request.number}.`,
      },
    ],
  );
}

/** Email 2: to the shop when a request arrives; the details stay in Tradeloom */
export function requestAlert(
  shop: Shop,
  request: EmailData['trade_in_request_alert'],
  appUrl: string,
): RenderedEmail {
  const count = request.devices.length;
  const subject = `Ny inbytesförfrågan #${request.number} – ${count} ${count === 1 ? 'enhet' : 'enheter'}, ${money(shop, request.offerTotal)}`;
  return renderBlocks(shop, subject, [
    ...summary(shop, request, 'Prisförslag totalt'),
    { link: 'Öppna förfrågan i Tradeloom', url: `${appUrl}/trade-in` },
    { p: 'Skicka fraktsedeln till kunden.' },
  ]);
}
