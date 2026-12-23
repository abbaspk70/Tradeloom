import type {
  EmailData,
  EmailKind,
  SentEmailKind,
  TradeInStatusEmailData,
} from '@app/shared';
import type { Shop } from '../shop.service';
import {
  REQUEST_ALERT_TEXT,
  REQUEST_RECEIVED_TEXT,
  alertValues,
  customerValues,
} from './trade-in-request';
import {
  DEVICE_ARRIVED_TEXT,
  FINAL_PRICE_CONFIRMED_TEXT,
  FINAL_PRICE_LOWER_TEXT,
  PAID_TEXT,
  RETURNED_PICKUP_TEXT,
  RETURNED_POST_TEXT,
  statusValues,
} from './trade-in-status';
import {
  passwordResetValues,
  signupApprovedValues,
  signupReviewAlertValues,
  teamInviteValues,
} from './tradeloom';
import {
  renderText,
  type EmailText,
  type EmailValues,
  type RenderedEmail,
} from './text-format';

/** A kind with its data: a queued job, or the example data of a preview */
export type EmailContent = {
  [K in SentEmailKind]: { kind: K; data: EmailData[K] };
}[SentEmailKind];

/** Tradeloom's text for each kind, used until the shop saves its own */
export const DEFAULT_TEXTS: Record<EmailKind, EmailText> = {
  trade_in_request_received: REQUEST_RECEIVED_TEXT,
  trade_in_request_alert: REQUEST_ALERT_TEXT,
  trade_in_device_arrived: DEVICE_ARRIVED_TEXT,
  trade_in_final_price_confirmed: FINAL_PRICE_CONFIRMED_TEXT,
  trade_in_final_price_lower: FINAL_PRICE_LOWER_TEXT,
  trade_in_paid: PAID_TEXT,
  trade_in_returned_post: RETURNED_POST_TEXT,
  trade_in_returned_pickup: RETURNED_PICKUP_TEXT,
};

/** Example data for previews (Settings → Emails) */
export const PREVIEW_CONTENT: Record<EmailKind, EmailContent> = (() => {
  const request = {
    number: 1001,
    devices: [
      { name: 'iPhone 13', storage: '128 GB', offer: 1850, finalPrice: 1850 },
      { name: 'iPhone 14', storage: null, offer: 2170, finalPrice: 2170 },
    ],
    offerTotal: 4020,
    payoutMethod: 'bank_transfer' as const,
  };
  const status: TradeInStatusEmailData = {
    ...request,
    customerName: 'Anna Svensson',
    finalTotal: 4020,
    customerNote: null,
  };
  const lower: TradeInStatusEmailData = {
    ...status,
    devices: [request.devices[0], { ...request.devices[1], finalPrice: 1700 }],
    finalTotal: 3550,
    customerNote: 'Skärmen på iPhone 14 har en spricka som inte nämndes.',
  };
  return {
    trade_in_request_received: {
      kind: 'trade_in_request_received',
      data: { ...request, customerName: 'Anna Svensson' },
    },
    trade_in_request_alert: { kind: 'trade_in_request_alert', data: request },
    trade_in_device_arrived: { kind: 'trade_in_device_arrived', data: status },
    trade_in_final_price_confirmed: {
      kind: 'trade_in_final_price_confirmed',
      data: status,
    },
    trade_in_final_price_lower: {
      kind: 'trade_in_final_price_lower',
      data: lower,
    },
    trade_in_paid: { kind: 'trade_in_paid', data: status },
    trade_in_returned_post: { kind: 'trade_in_returned_post', data: status },
    trade_in_returned_pickup: {
      kind: 'trade_in_returned_pickup',
      data: status,
    },
  };
})();

const placeholderValues = (
  content: EmailContent,
  shop: Shop,
  appUrl: string,
): EmailValues => {
  switch (content.kind) {
    case 'trade_in_request_received':
      return customerValues(shop, content.data);
    case 'trade_in_request_alert':
      return alertValues(shop, content.data, appUrl);
    case 'password_reset':
      return passwordResetValues(content.data, appUrl);
    case 'team_invite':
      return teamInviteValues(content.data, appUrl);
    case 'signup_review_alert':
      return signupReviewAlertValues(content.data, appUrl);
    case 'signup_approved':
      return signupApprovedValues(content.data, appUrl);
    default:
      // Emails 3–6
      return statusValues(shop, content.data);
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
