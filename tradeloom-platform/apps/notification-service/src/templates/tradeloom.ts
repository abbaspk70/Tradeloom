import { SHOP_TIME_ZONE } from '@app/shared';
import type { EmailData, TradeloomEmailKind } from '@app/shared';
import type { Shop } from '../shop.service';
import type { EmailText, EmailValues } from './text-format';

// Tradeloom's own emails (docs/design/emails.md, email 7; the team invitation; the
// signup approval emails, docs/design/signup-approval.md): sent as Tradeloom, not as
// the shop, in English like Tradeloom's screens; their texts are fixed (no Settings).

/** Tradeloom as the sender: its name on top and in the footer, no Reply-To */
export const TRADELOOM_SENDER: Shop = {
  name: 'Tradeloom',
  email: null,
  website: null,
  phone: null,
  locale: 'en-GB',
  currency: 'SEK',
  address: null,
};

export const TRADELOOM_TEXTS: Record<TradeloomEmailKind, EmailText> = {
  password_reset: {
    subject: 'Reset your Tradeloom password',
    body: `Someone asked to reset the password of your Tradeloom account ({email}).

Reset it here: {reset_link}

The link works once, for 1 hour.

If it was not you, ignore this email; your password stays as it is.`,
  },
  team_invite: {
    subject: '{inviter_name} invited you to {shop_name} on Tradeloom',
    body: `Hi {first_name},

{inviter_name} invited you to work with {shop_name} on Tradeloom.

Accept the invitation and choose your password here: {invite_link}

The link works once, for 7 days.

If you did not expect this, ignore this email.`,
  },
  signup_review_alert: {
    subject: 'New Tradeloom signup: {shop_name}',
    body: `{owner_name} ({owner_email}) signed up {shop_name} on Tradeloom, plan {plan}.

{what_now} {signups_link}`,
  },
  signup_approved: {
    subject: 'Your Tradeloom account is approved',
    body: `Hi {first_name},

{shop_name} is approved on Tradeloom. Sign in here: {login_link}`,
  },
  signup_received: {
    subject: 'We got your Tradeloom signup for {shop_name}',
    body: `Hi {first_name},

Thank you for signing up {shop_name} on Tradeloom. {next_step}

The link works once, for 7 days.

If you did not sign up, ignore this email.`,
  },
  email_confirm: {
    subject: 'Confirm your email for Tradeloom',
    body: `Hi {first_name},

Please confirm the email address of your Tradeloom account here: {confirm_link}

The link works once, for 7 days.

If you did not ask for this, ignore this email.`,
  },
  chat_usage_alert: {
    subject: "{shop_name}: the chat has used {percent} % of {month}'s messages",
    body: `The chat on {shop_name}'s website has answered {messages} of the {allowance} messages your plan includes for {month}.

{what_now}

See the chat's usage: {usage_link}`,
  },
  chat_weekly_summary: {
    subject: '{shop_name}: your chat last week ({week})',
    body: `Here is what the chat on {shop_name}'s website did from {week}.

**{answers}**

{leads}

{not_answered}

{month_usage}

See the leads: {leads_link}

You get this email every Monday when your chat had visitors. To stop it, turn off Weekly summary under Chat → Settings: {settings_link}`,
  },
  billing_trial_ending: {
    subject: '{shop_name}: your Tradeloom trial ends on {ends_on}',
    body: `Your trial of {plan_name} for {shop_name} ends on {ends_on}.

Choose a plan to keep everything working: {billing_link}

Without a plan, Tradeloom keeps your shop's data, but its screens stop and the chat on your website only takes contact requests (sent to you by email) until you choose one.`,
  },
  billing_payment_failed: {
    subject: "{shop_name}: we couldn't take your Tradeloom payment",
    body: `The payment for {plan_name} for {shop_name} failed.

Update your card under Manage billing: {billing_link}

Your plan keeps working for {grace_days} days. If the payment still fails then, the plan ends; your shop's data is kept.`,
  },
  billing_access_ended: {
    subject: '{shop_name}: your Tradeloom plan has ended',
    body: `{why}

{data_kept} If your plan had the chat, the chat on your website now only takes contact requests, sent to you by email, without answering questions.

Choose a plan to start again: {billing_link}`,
  },
  billing_pack_bought: {
    subject: '{shop_name}: {messages} extra chat messages for {month}',
    body: `{messages} extra chat messages are added to {shop_name}'s chat for {month}. The chat answers again at once if it had used all its messages.

Stripe sends the receipt and invoice separately. See your billing: {billing_link}`,
  },
  billing_price_change: {
    subject: '{shop_name}: the price of {plan_name} changes on {moves_on}',
    body: `From {moves_on}, {plan_name} for {shop_name} costs {new_price} a {interval} excl. VAT, instead of {old_price}.

The new price is charged from your first payment after that day. Nothing else about your plan changes.

To change plan or cancel before then, go to Billing: {billing_link}`,
  },
};

/** The accept page with the token (docs/design/team-members.md) */
export const teamInviteValues = (
  data: EmailData['team_invite'],
  appUrl: string,
): EmailValues => ({
  shop_name: data.shopName,
  inviter_name: data.inviterName,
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
  data: EmailData['signup_review_alert'],
  appUrl: string,
): EmailValues => ({
  shop_name: data.shopName,
  owner_name: data.ownerName,
  owner_email: data.ownerEmail,
  plan: data.plan ?? 'Tradeloom',
  what_now: data.opensOnConfirm
    ? 'No action needed: signups are not approved by hand, so the shop opens when its owner confirms the email. It is on the Signups screen:'
    : 'Nobody of the shop can sign in until you approve it:',
  signups_link: `${appUrl}/owner/signups`,
});

// What happens at each step, in the shop admin's words
const USAGE_ALERT_NEXT: Record<80 | 100, string> = {
  80: 'When all are used, the chat shows visitors the contact form instead of answering until the month ends. Visitors can still reach you that way.',
  100: 'Until the month ends, the chat shows visitors the contact form instead of answering. Their messages and contact forms are kept.',
};

/** "2026-12" → "December 2026" (Tradeloom's emails are in English) */
const monthName = (month: string) =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

/** The Usage tab of the shop's Chat screen */
export const chatUsageAlertValues = (
  data: EmailData['chat_usage_alert'],
  appUrl: string,
): EmailValues => ({
  shop_name: data.shopName,
  percent: String(data.percent),
  messages: data.messages.toLocaleString('en-GB'),
  allowance: data.allowance.toLocaleString('en-GB'),
  month: monthName(data.month),
  what_now: `${USAGE_ALERT_NEXT[data.percent]}\n\nTo answer more this month, buy extra messages under Settings → Billing: ${billingLink(appUrl)}`,
  usage_link: `${appUrl}/chat?tab=usage`,
});

/** "1 lead", "3 leads" */
const counted = (count: number, one: string, many: string) =>
  `${count.toLocaleString('en-GB')} ${count === 1 ? one : many}`;

/** "21–27 December 2026", "28 December 2026 – 3 January 2027" (the week's first and last day, UTC) */
export function weekName(from: string, to: string): string {
  const [first, last] = [from, to].map((day) => new Date(`${day}T00:00:00Z`));
  const day = (date: Date, parts: Intl.DateTimeFormatOptions) =>
    date.toLocaleDateString('en-GB', { ...parts, timeZone: 'UTC' });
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
  data: EmailData['chat_weekly_summary'],
  appUrl: string,
): EmailValues => ({
  shop_name: data.shopName,
  week: weekName(data.from, data.to),
  answers: `${counted(data.conversations, 'conversation', 'conversations')}, ${counted(data.answered, 'answer', 'answers')}`,
  leads:
    data.leads === 0
      ? 'No contact requests.'
      : `${counted(data.leads, 'contact request', 'contact requests')} came in${data.booked > 0 ? `, ${counted(data.booked, 'booking', 'bookings')} confirmed` : ''}.`,
  // Nothing when every question had an answer: the line is dropped
  not_answered:
    data.notAnswered === 0
      ? ''
      : `${counted(data.notAnswered, 'question', 'questions')} had no answer in your information. Add the answers so the chat knows next time: ${appUrl}/chat/unanswered`,
  month_usage: `${monthName(data.month)} so far: ${data.messages.toLocaleString('en-GB')} of ${data.allowance.toLocaleString('en-GB')} messages.`,
  leads_link: `${appUrl}/chat/leads`,
  settings_link: `${appUrl}/chat?tab=settings`,
});

/** Settings → Billing, where an admin chooses a plan or updates the card */
const billingLink = (appUrl: string) => `${appUrl}/settings?tab=billing`;

/** "2027-01-10T…" → "10 January 2027" (the day the trial ends, on the shop's clock) */
const dayName = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: SHOP_TIME_ZONE,
  });

export const billingTrialEndingValues = (
  data: EmailData['billing_trial_ending'],
  appUrl: string,
): EmailValues => ({
  shop_name: data.shopName,
  plan_name: data.planName,
  ends_on: dayName(data.endsAt),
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

const ENDED_WHY: Record<
  EmailData['billing_access_ended']['reason'],
  (plan: string, shop: string) => string
> = {
  trial: (plan, shop) =>
    `The trial of ${plan} for ${shop} has ended without a plan being chosen.`,
  payment: (plan, shop) =>
    `The payment for ${plan} for ${shop} failed again after the grace days, so the plan has ended.`,
  cancelled: (plan, shop) =>
    `The ${plan} plan for ${shop} was cancelled and has now ended.`,
};

export const billingAccessEndedValues = (
  data: EmailData['billing_access_ended'],
  appUrl: string,
): EmailValues => ({
  shop_name: data.shopName,
  why: ENDED_WHY[data.reason](data.planName, data.shopName),
  data_kept: data.deletesAt
    ? `Tradeloom keeps your shop's data until ${dayName(data.deletesAt)}; then the shop and its data are deleted.`
    : "Tradeloom keeps your shop's data.",
  billing_link: billingLink(appUrl),
});

export const billingPackBoughtValues = (
  data: EmailData['billing_pack_bought'],
  appUrl: string,
): EmailValues => ({
  shop_name: data.shopName,
  messages: data.messages.toLocaleString('en-GB'),
  month: monthName(data.month),
  billing_link: billingLink(appUrl),
});

/** Minor units as on the screens: "495 kr", "€49.50" */
const priceText = (amount: number, currency: 'SEK' | 'EUR') => {
  const units = (amount / 100).toLocaleString('en-GB', {
    maximumFractionDigits: 2,
    minimumFractionDigits: amount % 100 === 0 ? 0 : 2,
  });
  return currency === 'SEK' ? `${units} kr` : `€${units}`;
};

export const billingPriceChangeValues = (
  data: EmailData['billing_price_change'],
  appUrl: string,
): EmailValues => ({
  shop_name: data.shopName,
  plan_name: data.planName,
  old_price: priceText(data.from, data.currency),
  new_price: priceText(data.to, data.currency),
  interval: data.interval,
  moves_on: dayName(data.movesAt),
  billing_link: billingLink(appUrl),
});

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
  data: EmailData['signup_received'],
  appUrl: string,
): EmailValues => {
  const link = confirmLink(data.token, appUrl);
  return {
    shop_name: data.shopName,
    first_name: data.firstName,
    // One value with the link in it: the two cases differ in more than a sentence
    next_step: data.opensOnConfirm
      ? `Your shop opens, with its free trial, as soon as you confirm your email address here: ${link}`
      : `We look at every new shop before it opens, and email you as soon as yours is approved.\n\nMeanwhile, please confirm your email address here: ${link}`,
  };
};

export const emailConfirmValues = (
  data: EmailData['email_confirm'],
  appUrl: string,
): EmailValues => ({
  first_name: data.firstName,
  confirm_link: confirmLink(data.token, appUrl),
});
