import type { TradeInRequestRecord } from '@tradeloom/contracts';

// The emails notification-service sends (docs/design/emails.md). Each kind has one
// data type, so a producer sending the wrong data fails the build.
export const EMAIL_KINDS = [
  'trade_in_request_received',
  'trade_in_request_alert',
] as const;
export type EmailKind = (typeof EMAIL_KINDS)[number];

export interface TradeInEmailDevice {
  name: string;
  /** The priced size's label, e.g. "128 GB"; null for a device without sizes */
  storage: string | null;
  offer: number;
}

/** What every trade-in request email shows; never payout details, only the method */
export interface TradeInRequestEmailData {
  number: number;
  devices: TradeInEmailDevice[];
  offerTotal: number;
  payoutMethod: TradeInRequestRecord['payoutMethod'];
}

export interface EmailData {
  trade_in_request_received: TradeInRequestEmailData & { customerName: string };
  trade_in_request_alert: TradeInRequestEmailData;
}

/** Who an email goes to: the address in the job, or the shop's own (business profile e-mail) */
export const EMAIL_RECIPIENT: Record<EmailKind, 'job' | 'shop'> = {
  trade_in_request_received: 'job',
  trade_in_request_alert: 'shop',
};

/** The record an email is about (shown with that record, e.g. a request's emails) */
export interface EmailRef {
  resourceType: string;
  resourceId: string;
}

interface EmailJobOf<K extends EmailKind> {
  tenantId: string;
  kind: K;
  /** Required for kinds addressed to the job's recipient, ignored for the shop's */
  to?: string;
  data: EmailData[K];
  ref: EmailRef;
  /** Sent at most once per tenant and key (e.g. a request's final price) */
  onceKey?: string;
}

/** A job on the email queue */
export type EmailJob = { [K in EmailKind]: EmailJobOf<K> }[EmailKind];
