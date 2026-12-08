import type { EmailData, EmailKind } from '@app/shared';
import type { Shop } from '../shop.service';
import {
  REQUEST_ALERT_TEXT,
  REQUEST_RECEIVED_TEXT,
  alertValues,
  receivedValues,
} from './trade-in-request';
import {
  renderText,
  type EmailText,
  type EmailValues,
  type RenderedEmail,
} from './text-format';

/** A kind with its data: a queued job, or the example data of a preview */
export type EmailContent = {
  [K in EmailKind]: { kind: K; data: EmailData[K] };
}[EmailKind];

/** Tradeloom's text for each kind, used until the shop saves its own */
export const DEFAULT_TEXTS: Record<EmailKind, EmailText> = {
  trade_in_request_received: REQUEST_RECEIVED_TEXT,
  trade_in_request_alert: REQUEST_ALERT_TEXT,
};

/** Example data for previews (Settings → Emails) */
export const PREVIEW_CONTENT: Record<EmailKind, EmailContent> = (() => {
  const request = {
    number: 1001,
    devices: [
      { name: 'iPhone 13', storage: '128 GB', offer: 1850 },
      { name: 'iPhone 14', storage: null, offer: 2170 },
    ],
    offerTotal: 4020,
    payoutMethod: 'swish' as const,
  };
  return {
    trade_in_request_received: {
      kind: 'trade_in_request_received',
      data: { ...request, customerName: 'Anna Svensson' },
    },
    trade_in_request_alert: { kind: 'trade_in_request_alert', data: request },
  };
})();

const placeholderValues = (
  content: EmailContent,
  shop: Shop,
  appUrl: string,
): EmailValues => {
  switch (content.kind) {
    case 'trade_in_request_received':
      return receivedValues(shop, content.data);
    case 'trade_in_request_alert':
      return alertValues(shop, content.data, appUrl);
  }
};

/** The email of a job (or a preview) in the shop's text; `appUrl` is Tradeloom's own address */
export function renderEmail(
  content: EmailContent,
  text: EmailText,
  shop: Shop,
  appUrl: string,
): RenderedEmail {
  return renderText(shop, text, placeholderValues(content, shop, appUrl));
}
