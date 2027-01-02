import { BRAND_NAME } from '@tradeloom/brand';
import type { TradeloomLanguage } from './tradeloom';

// Tradeloom's own emails in English (docs/design/languages.md, step 3). The Swedish file
// has the same kinds, placeholders and phrases; tradeloom.spec.ts checks it.

export const TRADELOOM_EN: TradeloomLanguage = {
  locale: 'en-GB',
  texts: {
    password_reset: {
      subject: `Reset your ${BRAND_NAME} password`,
      body: `Someone asked to reset the password of your ${BRAND_NAME} account ({email}).

Reset it here: {reset_link}

The link works once, for 1 hour.

If it was not you, ignore this email; your password stays as it is.`,
    },
    team_invite: {
      subject: `{inviter_name} invited you to {shop_name} on ${BRAND_NAME}`,
      body: `Hi {first_name},

{inviter_name} invited you to work with {shop_name} on ${BRAND_NAME}.

Accept the invitation and choose your password here: {invite_link}

The link works once, for 7 days.

If you did not expect this, ignore this email.`,
    },
    signup_review_alert: {
      subject: `New ${BRAND_NAME} signup: {shop_name}`,
      body: `{owner_name} ({owner_email}) signed up {shop_name} on ${BRAND_NAME}, plan {plan}.

{what_now} {signups_link}`,
    },
    demo_interest_alert: {
      subject: `{shop_name} wants its ${BRAND_NAME} demo`,
      body: `{name} ({email}, {phone}) asked for {shop_name}'s demo from its link.

{message}

Check it is the shop's owner, then Hand over: {demo_link}`,
    },
    signup_approved: {
      subject: `Your ${BRAND_NAME} account is approved`,
      body: `Hi {first_name},

{shop_name} is approved on ${BRAND_NAME}. Sign in here: {login_link}`,
    },
    signup_received: {
      subject: `We got your ${BRAND_NAME} signup for {shop_name}`,
      body: `Hi {first_name},

Thank you for signing up {shop_name} on ${BRAND_NAME}. {next_step}

The link works once, for 7 days.

If you did not sign up, ignore this email.`,
    },
    email_confirm: {
      subject: `Confirm your email for ${BRAND_NAME}`,
      body: `Hi {first_name},

Please confirm the email address of your ${BRAND_NAME} account here: {confirm_link}

The link works once, for 7 days.

If you did not ask for this, ignore this email.`,
    },
    chat_usage_alert: {
      subject:
        "{shop_name}: the chat has used {percent} % of {month}'s messages",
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
    chat_price_list_problem: {
      subject: "{shop_name}: the chat's price list was not updated",
      body: `{why}

Until then the chat answers with the prices it had. See what happened and read the list again under Chat → Knowledge: {knowledge_link}

You get this email once; the chat tries again every night.`,
    },
    billing_trial_ending: {
      subject: `{shop_name}: your ${BRAND_NAME} trial ends on {ends_on}`,
      body: `Your trial of {plan_name} for {shop_name} ends on {ends_on}.

Choose a plan to keep everything working: {billing_link}

Without a plan, ${BRAND_NAME} keeps your shop's data, but its screens stop and the chat on your website only takes contact requests (sent to you by email) until you choose one.`,
    },
    billing_payment_failed: {
      subject: `{shop_name}: we couldn't take your ${BRAND_NAME} payment`,
      body: `The payment for {plan_name} for {shop_name} failed.

Update your card under Manage billing: {billing_link}

Your plan keeps working for {grace_days} days. If the payment still fails then, the plan ends; your shop's data is kept.`,
    },
    billing_access_ended: {
      subject: `{shop_name}: your ${BRAND_NAME} plan has ended`,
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
  },
  phrases: {
    someAdmin: 'An admin',
    reviewOpensOnConfirm:
      'No action needed: signups are not approved by hand, so the shop opens when its owner confirms the email. It is on the Signups screen:',
    reviewByHand: 'Nobody of the shop can sign in until you approve it:',
    noPhone: 'no phone',
    usageNext: {
      80: 'When all are used, the chat shows visitors the contact form instead of answering until the month ends. Visitors can still reach you that way.',
      100: 'Until the month ends, the chat shows visitors the contact form instead of answering. Their messages and contact forms are kept.',
    },
    buyMore: (link) =>
      `To answer more this month, buy extra messages under Settings → Billing: ${link}`,
    conversations: (count, n) =>
      `${n} ${count === 1 ? 'conversation' : 'conversations'}`,
    answers: (count, n) => `${n} ${count === 1 ? 'answer' : 'answers'}`,
    noLeads: 'No contact requests.',
    leads: (count, n) =>
      `${n} ${count === 1 ? 'contact request' : 'contact requests'} came in`,
    booked: (count, n) =>
      `, ${n} ${count === 1 ? 'booking' : 'bookings'} confirmed`,
    notAnswered: (count, n, link) =>
      `${n} ${count === 1 ? 'question' : 'questions'} had no answer in your information. Add the answers so the chat knows next time: ${link}`,
    monthUsage: (month, messages, allowance) =>
      `${month} so far: ${messages} of ${allowance} messages.`,
    priceListWhy: {
      read: 'The chat could not read your price list from its link, so its prices were not updated.',
      file: 'Your price list has rows the chat cannot read (a price that is not a number, an address without https), so none of it was applied.',
      import:
        'Your price list could not be applied (more services than your plan includes, or the same service twice), so none of it was applied.',
    },
    priceListWouldRemove: (removing, existing) =>
      `Your price list would remove ${removing} of the chat's ${existing} services. That looks like a broken file, so nothing was changed. If the services really are gone, apply it under Chat → Knowledge.`,
    endedWhy: {
      trial: (plan, shop) =>
        `The trial of ${plan} for ${shop} has ended without a plan being chosen.`,
      payment: (plan, shop) =>
        `The payment for ${plan} for ${shop} failed again after the grace days, so the plan has ended.`,
      cancelled: (plan, shop) =>
        `The ${plan} plan for ${shop} was cancelled and has now ended.`,
    },
    dataKeptUntil: (day) =>
      `${BRAND_NAME} keeps your shop's data until ${day}; then the shop and its data are deleted.`,
    dataKept: `${BRAND_NAME} keeps your shop's data.`,
    interval: { month: 'month', year: 'year' },
    opensOnConfirm: (link) =>
      `Your shop opens, with its free trial, as soon as you confirm your email address here: ${link}`,
    waitsForApproval: (link) =>
      `We look at every new shop before it opens, and email you as soon as yours is approved.\n\nMeanwhile, please confirm your email address here: ${link}`,
  },
};
