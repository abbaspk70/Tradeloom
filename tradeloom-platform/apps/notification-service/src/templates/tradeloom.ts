import { BRAND_NAME } from '@tradeloom/brand';
import { DEFAULT_CURRENCY, SHOP_TIME_ZONE } from '@app/shared';
import type {
  EmailData,
  Locale,
  TradeloomEmailKind,
  UiLanguage,
} from '@app/shared';
import type { OperatorContacts, Shop } from '../shop.service';
import type { EmailText, EmailValues } from './text-format';
import { TRADELOOM_EN } from './tradeloom-en';
import { TRADELOOM_SV } from './tradeloom-sv';

// Tradeloom's own emails (docs/design/emails.md, email 7; the team invitation; the
// signup approval emails, docs/design/signup-approval.md): sent as Tradeloom, not as
// the shop; their texts are fixed (no Settings), one file per language
// (docs/design/languages.md, step 3): the recipient's language, else the shop's.

/** The sentences a value is built from, per language ("n" is the count already formatted) */
export interface TradeloomPhrases {
  /** The inviter, when the invitation has no name (the admin's account is gone) */
  someAdmin: string;
  reviewOpensOnConfirm: string;
  reviewByHand: string;
  // A demo request without a phone number
  noPhone: string;
  usageNext: Record<80 | 100, string>;
  buyMore: (link: string) => string;
  conversations: (count: number, n: string) => string;
  answers: (count: number, n: string) => string;
  noLeads: string;
  leads: (count: number, n: string) => string;
  booked: (count: number, n: string) => string;
  notAnswered: (count: number, n: string, link: string) => string;
  monthUsage: (month: string, messages: string, allowance: string) => string;
  priceListWhy: Record<
    Exclude<EmailData['chat_price_list_problem']['reason'], 'wouldRemove'>,
    string
  >;
  priceListWouldRemove: (removing: string, existing: string) => string;
  endedWhy: Record<
    EmailData['billing_access_ended']['reason'],
    (plan: string, shop: string) => string
  >;
  dataKeptUntil: (day: string) => string;
  dataKept: string;
  interval: Record<EmailData['billing_price_change']['interval'], string>;
  opensOnConfirm: (link: string) => string;
  waitsForApproval: (link: string) => string;
}

/** One language's texts and phrases; `locale` formats its numbers and dates */
export interface TradeloomLanguage {
  locale: Locale;
  texts: Record<TradeloomEmailKind, EmailText>;
  phrases: TradeloomPhrases;
}

export const TRADELOOM_LANGUAGES: Record<UiLanguage, TradeloomLanguage> = {
  sv: TRADELOOM_SV,
  en: TRADELOOM_EN,
};

/** A shop's language as Tradeloom's emails have it: its business profile's locale */
export const languageOfLocale = (locale: Locale): UiLanguage =>
  locale.startsWith('en') ? 'en' : 'sv';

/**
 * Tradeloom as the sender, in a language: its name on top and in the footer with its
 * website and support address (its company details, when set); replies go to that
 * address (none before it is set)
 */
export const tradeloomSender = (
  language: UiLanguage,
  contacts: OperatorContacts,
): Shop => ({
  name: BRAND_NAME,
  email: contacts.email,
  website: contacts.website,
  phone: null,
  locale: TRADELOOM_LANGUAGES[language].locale,
  currency: DEFAULT_CURRENCY,
  address: null,
});

/** The language and its formatting, from the sender `tradeloomSender` made */
const languageOf = (sender: Shop) => {
  const language = TRADELOOM_LANGUAGES[languageOfLocale(sender.locale)];
  const number = (value: number) => value.toLocaleString(language.locale);
  return { ...language, number };
};

/** The accept page with the token (docs/design/team-members.md) */
export const teamInviteValues = (
  sender: Shop,
  data: EmailData['team_invite'],
  appUrl: string,
): EmailValues => ({
  shop_name: data.shopName,
  inviter_name: data.inviterName || languageOf(sender).phrases.someAdmin,
  first_name: data.firstName,
  invite_link: `${appUrl}/accept-invite?token=${encodeURIComponent(data.token)}`,
});

/** The reset page with the token; `appUrl` is Tradeloom's own address */
export const passwordResetValues = (
  data: EmailData['password_reset'],
  appUrl: string,
): EmailValues => ({
  email: data.email,
  reset_link: `${appUrl}/reset-password?token=${encodeURIComponent(data.token)}`,
});

/** The Signups screen, where a super admin approves the shop */
export const signupReviewAlertValues = (
  sender: Shop,
  data: EmailData['signup_review_alert'],
  appUrl: string,
): EmailValues => {
  const { phrases } = languageOf(sender);
  return {
    shop_name: data.shopName,
    owner_name: data.ownerName,
    owner_email: data.ownerEmail,
    plan: data.plan ?? 'Tradeloom',
    what_now: data.opensOnConfirm
      ? phrases.reviewOpensOnConfirm
      : phrases.reviewByHand,
    signups_link: `${appUrl}/owner/signups`,
  };
};

/** "2026-12" → "December 2026" / "december 2026" */
const monthName = (month: string, locale: Locale) =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString(locale, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

/** The Usage tab of the shop's Chat screen */
export const chatUsageAlertValues = (
  sender: Shop,
  data: EmailData['chat_usage_alert'],
  appUrl: string,
): EmailValues => {
  const { phrases, locale, number } = languageOf(sender);
  return {
    shop_name: data.shopName,
    percent: String(data.percent),
    messages: number(data.messages),
    allowance: number(data.allowance),
    month: monthName(data.month, locale),
    what_now: `${phrases.usageNext[data.percent]}\n\n${phrases.buyMore(billingLink(appUrl))}`,
    usage_link: `${appUrl}/chat?tab=usage`,
  };
};

/** Why the chat's prices were not updated, and where to look */
export const chatPriceListProblemValues = (
  sender: Shop,
  data: EmailData['chat_price_list_problem'],
  appUrl: string,
): EmailValues => {
  const { phrases, number } = languageOf(sender);
  return {
    shop_name: data.shopName,
    why:
      data.reason === 'wouldRemove'
        ? phrases.priceListWouldRemove(
            number(data.removing),
            number(data.existing),
          )
        : phrases.priceListWhy[data.reason],
    knowledge_link: `${appUrl}/chat?tab=knowledge#chat-price-list`,
  };
};

/**
 * "21–27 December 2026", "28 December 2026 – 3 January 2027" (the week's first and last
 * day, UTC), in the locale's month names
 */
export function weekName(from: string, to: string, locale: Locale): string {
  const [first, last] = [from, to].map((day) => new Date(`${day}T00:00:00Z`));
  const day = (date: Date, parts: Intl.DateTimeFormatOptions) =>
    date.toLocaleDateString(locale, { ...parts, timeZone: 'UTC' });
  const full = { day: 'numeric', month: 'long', year: 'numeric' } as const;
  if (first.getUTCFullYear() !== last.getUTCFullYear()) {
    return `${day(first, full)} – ${day(last, full)}`;
  }
  if (first.getUTCMonth() !== last.getUTCMonth()) {
    return `${day(first, { day: 'numeric', month: 'long' })} – ${day(last, full)}`;
  }
  return `${first.getUTCDate()}–${day(last, full)}`;
}

/** Last week's chat: counts only, links to the screens that act on them */
export const chatWeeklySummaryValues = (
  sender: Shop,
  data: EmailData['chat_weekly_summary'],
  appUrl: string,
): EmailValues => {
  const { phrases, locale, number } = languageOf(sender);
  return {
    shop_name: data.shopName,
    week: weekName(data.from, data.to, locale),
    answers: `${phrases.conversations(data.conversations, number(data.conversations))}, ${phrases.answers(data.answered, number(data.answered))}`,
    leads:
      data.leads === 0
        ? phrases.noLeads
        : `${phrases.leads(data.leads, number(data.leads))}${data.booked > 0 ? phrases.booked(data.booked, number(data.booked)) : ''}.`,
    // Nothing when every question had an answer: the line is dropped
    not_answered:
      data.notAnswered === 0
        ? ''
        : phrases.notAnswered(
            data.notAnswered,
            number(data.notAnswered),
            `${appUrl}/chat/unanswered`,
          ),
    month_usage: phrases.monthUsage(
      monthName(data.month, locale),
      number(data.messages),
      number(data.allowance),
    ),
    leads_link: `${appUrl}/chat/leads`,
    settings_link: `${appUrl}/chat?tab=settings`,
  };
};

/** Settings → Billing, where an admin chooses a plan or updates the card */
const billingLink = (appUrl: string) => `${appUrl}/settings?tab=billing`;

/** "2027-01-10T…" → "10 January 2027" / "10 januari 2027" (on the shop's clock) */
const dayName = (iso: string, locale: Locale) =>
  new Date(iso).toLocaleDateString(locale, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: SHOP_TIME_ZONE,
  });

export const billingTrialEndingValues = (
  sender: Shop,
  data: EmailData['billing_trial_ending'],
  appUrl: string,
): EmailValues => ({
  shop_name: data.shopName,
  plan_name: data.planName,
  ends_on: dayName(data.endsAt, sender.locale),
  billing_link: billingLink(appUrl),
});

export const billingPaymentFailedValues = (
  data: EmailData['billing_payment_failed'],
  appUrl: string,
): EmailValues => ({
  shop_name: data.shopName,
  plan_name: data.planName,
  grace_days: String(data.graceDays),
  billing_link: billingLink(appUrl),
});

export const billingAccessEndedValues = (
  sender: Shop,
  data: EmailData['billing_access_ended'],
  appUrl: string,
): EmailValues => {
  const { phrases, locale } = languageOf(sender);
  return {
    shop_name: data.shopName,
    why: phrases.endedWhy[data.reason](data.planName, data.shopName),
    data_kept: data.deletesAt
      ? phrases.dataKeptUntil(dayName(data.deletesAt, locale))
      : phrases.dataKept,
    billing_link: billingLink(appUrl),
  };
};

export const billingPackBoughtValues = (
  sender: Shop,
  data: EmailData['billing_pack_bought'],
  appUrl: string,
): EmailValues => {
  const { locale, number } = languageOf(sender);
  return {
    shop_name: data.shopName,
    messages: number(data.messages),
    month: monthName(data.month, locale),
    billing_link: billingLink(appUrl),
  };
};

/** Minor units as on the screens: "495 kr", "€49.50" / "49,50 €" */
const priceText = (amount: number, currency: 'SEK' | 'EUR', locale: Locale) => {
  const units = (amount / 100).toLocaleString(locale, {
    maximumFractionDigits: 2,
    minimumFractionDigits: amount % 100 === 0 ? 0 : 2,
  });
  if (currency === 'SEK') return `${units} kr`;
  return locale === 'en-GB' ? `€${units}` : `${units} €`;
};

export const billingPriceChangeValues = (
  sender: Shop,
  data: EmailData['billing_price_change'],
  appUrl: string,
): EmailValues => {
  const { phrases, locale } = languageOf(sender);
  return {
    shop_name: data.shopName,
    plan_name: data.planName,
    old_price: priceText(data.from, data.currency, locale),
    new_price: priceText(data.to, data.currency, locale),
    interval: phrases.interval[data.interval],
    moves_on: dayName(data.movesAt, locale),
    billing_link: billingLink(appUrl),
  };
};

/** A prospect's request from a demo's link: who, and the demo's screen */
export const demoInterestAlertValues = (
  sender: Shop,
  data: EmailData['demo_interest_alert'],
  appUrl: string,
): EmailValues => {
  const { phrases } = languageOf(sender);
  return {
    shop_name: data.shopName,
    name: data.name,
    email: data.email,
    phone: data.phone ?? phrases.noPhone,
    message: data.message ?? '',
    demo_link: `${appUrl}/owner/demos/${data.demoId}`,
  };
};

export const signupApprovedValues = (
  data: EmailData['signup_approved'],
  appUrl: string,
): EmailValues => ({
  shop_name: data.shopName,
  first_name: data.firstName,
  login_link: `${appUrl}/login`,
});

/** The confirm page with the token (docs/design/onboarding.md OB1) */
const confirmLink = (token: string, appUrl: string): string =>
  `${appUrl}/verify-email?token=${encodeURIComponent(token)}`;

export const signupReceivedValues = (
  sender: Shop,
  data: EmailData['signup_received'],
  appUrl: string,
): EmailValues => {
  const { phrases } = languageOf(sender);
  const link = confirmLink(data.token, appUrl);
  return {
    shop_name: data.shopName,
    first_name: data.firstName,
    // One value with the link in it: the two cases differ in more than a sentence
    next_step: data.opensOnConfirm
      ? phrases.opensOnConfirm(link)
      : phrases.waitsForApproval(link),
  };
};

export const emailConfirmValues = (
  data: EmailData['email_confirm'],
  appUrl: string,
): EmailValues => ({
  first_name: data.firstName,
  confirm_link: confirmLink(data.token, appUrl),
});
