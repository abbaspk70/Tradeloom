import type {
  SentEmailKind,
  TradeInRequestRecord,
  UiLanguage,
} from '@tradeloom/contracts';

// The emails notification-service sends (docs/design/emails.md; the kinds are
// EMAIL_KINDS in @tradeloom/contracts). Each kind has one data type, so a producer
// sending the wrong data fails the build.

export interface TradeInEmailDevice {
  name: string;
  /** The priced size's label, e.g. "128 GB"; null for a device without sizes */
  storage: string | null;
  offer: number;
  /** After the check; null until the shop enters it */
  finalPrice: number | null;
}

/** What every trade-in request email shows; never payout details, only the method */
export interface TradeInRequestEmailData {
  number: number;
  devices: TradeInEmailDevice[];
  offerTotal: number;
  payoutMethod: TradeInRequestRecord['payoutMethod'];
}

/** The customer's emails: addressed by name */
export interface TradeInCustomerEmailData extends TradeInRequestEmailData {
  customerName: string;
}

/** The status emails 3–6: also the final total and the shop's note to the customer */
export interface TradeInStatusEmailData extends TradeInCustomerEmailData {
  /** The sum of the final prices once every device has one */
  finalTotal: number | null;
  customerNote: string | null;
}

export interface EmailData {
  trade_in_request_received: TradeInCustomerEmailData;
  trade_in_request_alert: TradeInRequestEmailData;
  trade_in_device_arrived: TradeInStatusEmailData;
  trade_in_final_price_confirmed: TradeInStatusEmailData;
  trade_in_final_price_lower: TradeInStatusEmailData;
  trade_in_paid: TradeInStatusEmailData;
  trade_in_returned_post: TradeInStatusEmailData;
  trade_in_returned_pickup: TradeInStatusEmailData;
  /** To the shop's hand-off address: a visitor sent the chat's contact form (docs/design/chatbot.md § 9) */
  chat_lead_alert: {
    name: string;
    email: string | null;
    phone: string | null;
    question: string;
    // A booking request's time that suits the visitor; absent in jobs queued before step 5b
    preferredTime?: string | null;
    // The location the visitor chose (its name); absent in jobs queued before locations
    location?: string | null;
    conversation: { role: 'user' | 'assistant'; text: string }[];
    // The lead, so the email links to it (/chat/leads?lead=…); absent in jobs queued before
    leadId?: string;
  };
  /**
   * To the visitor who sent the contact form with an email address, when the shop switched it on.
   * It carries nothing the visitor typed: anyone can enter someone else's address
   */
  chat_lead_received: Record<string, never>;
  /**
   * To the visitor's address, when the shop confirms a booking request (docs/design/chatbot.md
   * step 5c): the shop's words only, as above
   */
  chat_booking_confirmed: {
    bookedTime: string;
    note: string | null;
    // The booking's location, one line each (name, street, postal code and city); null or
    // absent: the shop's first active location
    address?: string | null;
  };
  /** The token goes into the reset link notification-service builds (APP_URL) */
  password_reset: { email: string; token: string };
  /** An invitation to join a shop; the token goes into the accept link */
  team_invite: {
    shopName: string;
    inviterName: string;
    firstName: string;
    token: string;
  };
  /** To each super admin: a new shop waits for approval (docs/design/signup-approval.md) */
  signup_review_alert: {
    shopName: string;
    ownerName: string;
    ownerEmail: string;
    // The plan asked for (absent in alerts queued before plans were asked at signup)
    plan?: string;
    // Signups not approved by hand: the shop opens when its owner confirms the email
    opensOnConfirm?: boolean;
  };
  /** To each super admin: a prospect asked for a demo shop from its link (go-to-market.md → M3b) */
  demo_interest_alert: {
    shopName: string;
    name: string;
    email: string;
    phone: string | null;
    message: string | null;
    // The demo's screen in the owner area
    demoId: string;
  };
  /** To the person who signed up, once the shop is approved */
  signup_approved: { shopName: string; firstName: string };
  /** To the person who signed up, while the shop waits: the confirm link (docs/design/onboarding.md OB1) */
  signup_received: {
    shopName: string;
    firstName: string;
    token: string;
    // Signups not approved by hand: confirming opens the shop (absent: it waits for approval)
    opensOnConfirm?: boolean;
  };
  /** The confirm link alone: a signup approved at once, a changed address, Send again */
  email_confirm: { firstName: string; token: string };
  /** To each admin of a shop: its chat used 80 or 100 % of the month's messages (docs/design/chatbot.md § 6) */
  chat_usage_alert: {
    shopName: string;
    percent: 80 | 100;
    messages: number;
    allowance: number;
    // "2026-12" (UTC)
    month: string;
  };
  /**
   * To each admin every Monday: last week's chat on the website (docs/design/chatbot.md L1),
   * counts only, nothing a visitor wrote
   */
  chat_weekly_summary: {
    shopName: string;
    // The week, first and last day ("2026-12-21", "2026-12-27", UTC)
    from: string;
    to: string;
    conversations: number;
    answered: number;
    notAnswered: number;
    leads: number;
    booked: number;
    // The month so far, as the Usage tab shows it
    month: string;
    messages: number;
    allowance: number;
  };
  /**
   * To each admin: the chat's price list from a link failed to read or is held, so the chat
   * keeps its last list (docs/design/chatbot.md L6); once per run of failed reads
   */
  chat_price_list_problem: {
    shopName: string;
    // ChatPriceListProblem's kind
    reason: 'read' | 'file' | 'import' | 'wouldRemove';
    // A held read: the services it would remove, of those the chat has
    removing: number;
    existing: number;
  };
  /** To each admin, 3 days before a trial without a plan ends (docs/design/billing.md § 5) */
  billing_trial_ending: { shopName: string; planName: string; endsAt: string };
  /** To each admin: a payment failed; the plan stays for `graceDays` */
  billing_payment_failed: {
    shopName: string;
    planName: string;
    graceDays: number;
  };
  /** To each admin: the shop's plan ended (its data kept, until `deletesAt` when set) */
  billing_access_ended: {
    shopName: string;
    planName: string;
    reason: 'trial' | 'payment' | 'cancelled';
    // When the shop and its data are deleted (RetentionSettings.endedShopMonths); absent: kept
    deletesAt?: string;
  };
  /** To each admin: extra chat messages bought for a month */
  billing_pack_bought: {
    shopName: string;
    messages: number;
    // "2026-12" (UTC)
    month: string;
  };
  /** To each admin, 30 days ahead: the shop moves from an earlier price to the plan's current one */
  billing_price_change: {
    shopName: string;
    planName: string;
    currency: 'SEK' | 'EUR';
    interval: 'month' | 'year';
    // Minor units excl. VAT
    from: number;
    to: number;
    // From this day the new price is charged, at the next renewal
    movesAt: string;
  };
}

/** Who an email goes to: the address in the job, or the shop's own (business profile e-mail) */
export const EMAIL_RECIPIENT: Record<SentEmailKind, 'job' | 'shop'> = {
  trade_in_request_received: 'job',
  trade_in_request_alert: 'shop',
  trade_in_device_arrived: 'job',
  trade_in_final_price_confirmed: 'job',
  trade_in_final_price_lower: 'job',
  trade_in_paid: 'job',
  trade_in_returned_post: 'job',
  trade_in_returned_pickup: 'job',
  // The chat's hand-off address, else the business profile's (chat-service decides)
  chat_lead_alert: 'job',
  // The address the visitor gave
  chat_lead_received: 'job',
  chat_booking_confirmed: 'job',
  password_reset: 'job',
  team_invite: 'job',
  signup_review_alert: 'job',
  demo_interest_alert: 'job',
  signup_approved: 'job',
  signup_received: 'job',
  email_confirm: 'job',
  // Each of the shop's admins (chat-service decides)
  chat_usage_alert: 'job',
  chat_weekly_summary: 'job',
  chat_price_list_problem: 'job',
  // Each of the shop's admins (billing-service decides)
  billing_trial_ending: 'job',
  billing_payment_failed: 'job',
  billing_access_ended: 'job',
  billing_pack_bought: 'job',
  billing_price_change: 'job',
};

/** The record an email is about (shown with that record, e.g. a request's emails) */
export interface EmailRef {
  resourceType: string;
  resourceId: string;
}

interface EmailJobOf<K extends SentEmailKind> {
  tenantId: string;
  kind: K;
  /** Required for kinds addressed to the job's recipient, ignored for the shop's */
  to?: string;
  data: EmailData[K];
  ref: EmailRef;
  /** Sent at most once per tenant and key (e.g. a request's final price) */
  onceKey?: string;
  /**
   * Tradeloom's own emails: the recipient's language (User.language, or the signup page's);
   * absent: the shop's (its business profile). The shop's emails ignore it
   */
  language?: UiLanguage;
}

/** A job on the email queue */
export type EmailJob = { [K in SentEmailKind]: EmailJobOf<K> }[SentEmailKind];
