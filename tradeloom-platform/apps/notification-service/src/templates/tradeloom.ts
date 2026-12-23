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
    body: `{owner_name} ({owner_email}) signed up {shop_name} on Tradeloom.

Nobody of the shop can sign in until you approve it: {signups_link}`,
  },
  signup_approved: {
    subject: 'Your Tradeloom account is approved',
    body: `Hi {first_name},

{shop_name} is approved on Tradeloom. Sign in here: {login_link}`,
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
  signups_link: `${appUrl}/signups`,
});

export const signupApprovedValues = (
  data: EmailData['signup_approved'],
  appUrl: string,
): EmailValues => ({
  shop_name: data.shopName,
  first_name: data.firstName,
  login_link: `${appUrl}/login`,
});
