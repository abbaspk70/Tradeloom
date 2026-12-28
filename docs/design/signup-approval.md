# Signups wait for approval

**Status:** Built 2026-12-23 · decided 2026-12-23 (wait for approval; approved on a screen in Tradeloom) · decided 2026-12-27: approval by hand until B7, then automatic (§ Manual approval until payments are live) · the switch to automatic built 2026-12-28 (§ Approval on a confirmed email), left on by hand until B7

## Problem

Anyone could sign up on the live server and get a working shop at once. Tradeloom is not open to the public yet: new shops should only get in once Tradeloom's operator has said yes.

## Decisions

- **The plan is asked at signup** (2026-12-25, docs/design/chatbot.md step 4c): `plan` (`chat`, `chat_pro`, `tradeloom`; absent: `tradeloom`) sets `Tenant.features` when the shop is created; the alert email names it, and the operator can change it on approval.
- **Signup still works, but the shop waits.** `POST /auth/signup` creates the shop and its owner as before, with `Tenant.approval = pending`, and answers `{ status: 'pending' }` without a session. The signup page then says the shop is waiting and that an email follows.
- **Nobody of a waiting or rejected shop gets in**, by any route. `tenant-access.ts` (auth-service) is the one check: approval `approved` and `isActive`. It runs:
  - when a session starts (`AuthService.signIn`: login, refresh, accepting an invitation), refused with 403 and a message the login page shows ("Your account is waiting for approval…", "Your signup was not approved.", "This shop is deactivated.");
  - on every request (`validateToken` for JWTs, `ApiTokenService.validate` for API tokens and Claude connections), so a change takes effect at once;
  - in the OAuth code and refresh exchange, so a waiting shop gets no Claude connection.
- **Tradeloom's operator approves on a screen.** The operator is a `SUPER_ADMIN` user (the role existed; nothing gave it). They see **Signups** in the sidebar: tabs Waiting / Approved / Rejected, each signup with its owner, Approve and (while waiting) Reject. Routes: `GET /signups?approval=&page=&limit=`, `POST /signups/:tenantId/approve`, `POST /signups/:tenantId/reject`, super admin only, never API tokens.
  - Approve works on a waiting or a rejected signup; approving twice changes nothing and sends one email.
  - Reject only a waiting one (409 otherwise): an approved shop is switched off with `Tenant.isActive`, not by rejecting it.
  - A super admin cannot review their own shop (400).
  - Rejected shops stay as rows (nothing in them: they never signed in), so a mistake can be undone by approving.
- **Emails** (Tradeloom's own, in English, `notification-service/src/templates/tradeloom.ts`):
  - `signup_review_alert` to every active super admin: who signed up, with a link to `/owner/signups` (the screen moved into the owner area 2026-12-26, billing.md § 1; `/signups` redirects). Queued after the signup commits; a failed queue is logged (`signup_alert_failed`) and never fails the signup.
  - `signup_approved` to the owner once approved: a link to sign in. Rejecting sends nothing.
  - `signup_received` to the owner right after signing up: the shop waits, and the link to confirm the email (docs/design/onboarding.md OB1).
- **Who is the operator.** No screen gives `SUPER_ADMIN`, on purpose. `scripts/data-fixes/make-platform-owner.sql` sets it for one email, given as a psql variable (the repository is public, so the email is never in a file). The person signs in again afterwards.
- **Shops that existed** (phoneneed.se) are approved by the migration (`20261223120000_tenant_approval`: existing rows `approved`, the default then `pending`).
- **Test stacks:** `SIGNUP_AUTO_APPROVE=true` approves a signup at once and signs in, as before (`{ status: 'approved', ...tokens }`). `docker-compose.prod.yml` pins it to `false` on the server, whatever `.env` says.

## Manual approval until payments are live (decided 2026-12-27)

Approval by hand stays **until B7** (docs/design/billing.md), then signups are approved automatically.

- **Why keep it now:** card payments are off on the server, so an approved shop is `free` with no end: automatic approval would give Tradeloom away to anyone. Every shop also costs money (each chat answer is a paid Claude API call, web pages are read for it) and Tradeloom's emails (lead alerts, visitor copies) go from one shared sender whose reputation spam signups would harm. With few shops, approving each one also lets the operator see who signs up and offer an own deal.
- **Why switch at B7:** with payments on, the trial bounds the risk (14 days, 200 messages, then pay or `ended`), and waiting for a person loses signups made outside the operator's hours; manual approval does not scale.
- **Built before the switch, as part of B7:**
  1. **Email verification**: the signup's email is confirmed by a link before the trial starts. The link, `User.emailVerifiedAt` and the Signups screen's "Email confirmed" are built (2026-12-27, docs/design/onboarding.md OB1); B7 adds only that the trial waits for it.
  2. **A signup rate limit** per IP, like the password reset's.
  3. **Approve signups by hand: on / off** in the owner area's Billing settings: off at B7; switched on, signups wait as they do today, at once. The approval code and the Signups screen stay.
  4. The `signup_review_alert` email stays, as information, without an action.

## Approval on a confirmed email (built 2026-12-28)

The three additions above, built ahead of B7. Nothing changes on the server until the operator switches approval by hand off there.

- **The switch**: `BillingSettings.approveSignupsByHand` (default on; migration `20261228200000_signups_by_hand`), **Approve signups by hand** in Owner → Plans → Billing settings. billing-service owns it and refuses off (400) while payments are off: an approved shop would be free with no end. A billing-service started without Stripe keys switches it back on (`signups_by_hand_restored`). auth-service only reads it.
- **Off, a signup still waits, for its owner instead of the operator.** The shop is created `pending` as before, so the one access check (`tenant-access.ts`) still keeps everybody out. The answer is `{ status: 'pending', waitsFor: 'email' }` (`'approval'` when by hand); the signup page says the shop opens once the email is confirmed.
- **Confirming opens it.** `POST /auth/verify-email` with the owner's link approves the shop when it is still `pending` and approval is not by hand (`SignupReviewService.approveOnConfirmedEmail`: `updateMany … approval: 'pending', isActive: true`, so a rejected, approved or switched-off shop is left alone), then publishes `tenant_approved`, which starts the trial (billing-service). It answers `shopOpened: true`; the page says so, and no `signup_approved` email is sent. A lost billing event is logged (`billing_approval_event_failed`) and does not fail the confirmation: the link is used up; the operator's Approve sends the event again.
- **Sign-in before confirming** says "Confirm your email first: your shop opens with the link we emailed you." (`CONFIRM_EMAIL_FIRST_MESSAGE`), and the login page offers Send again.
- **The emails say which way**: `signup_received` and `signup_review_alert` carry `opensOnConfirm` (absent: the by-hand text). The operator's says "No action needed" and links to the Signups screen, which notes that signups open on their own.
- **Switching it back on** takes effect at once: a waiting shop confirmed later waits for the operator. Switching it off does not open shops already waiting; the operator approves those by hand (their owners may have confirmed already).
- **The rate limit**: `POST /auth/signup` takes 5 signups an hour per client IP (`SIGNUP_THROTTLE`, api-gateway `throttle.ts`: the password routes' 10 a minute plus a named `hour` throttler, generous on every other route), whether or not approval is by hand. Test stacks that sign up many shops set `SIGNUP_LIMIT_PER_HOUR`; `docker-compose.prod.yml` pins it empty on the server.
- **Verification**: unit (`billing-settings.service.spec.ts`, the signup, sign-in and verify cases in `auth.service.spec.ts`, `email-verification.service.spec.ts`, `signup-review.service.spec.ts`, the email variants in `render-email.spec.ts`, `throttle.spec.ts`); throwaway stack with payments in test mode, 27 checks (by hand as before; off: the emails, the sign-in refusal, confirming opens the shop and starts its trial, the link once; a rejected shop stays rejected; back on, a later confirmation waits; 400 for a non-boolean, 403 for a shop admin; the 9th signup in an hour a 429, login not limited) and 11 in a browser (the setting and its help, the Signups note, the signup page, the login refusal with Send again, the confirm page, then the dashboard; axe clean, no CSP violation).
- **At B7**: switch it off on the Billing settings once live payments work.

## Ownership

auth-service owns signups: it creates the tenant and its owner, so it also owns `Tenant.approval` (`SignupReviewService`) and the access check. tenant-service keeps the rest of the tenant (name, settings, `isActive`).

Related fix in the same change (security commit): `POST /tenants` (a tenant without a user, for anyone) and `GET /tenants/slug/:slug` (any tenant's record) were public and unused; both are super admin only now.

## Verification

- Unit: `tenant-access.spec.ts`, `signup-review.service.spec.ts`, signup and refusal cases in `auth.service.spec.ts`, `api-token.service.spec.ts`, `oauth.service.spec.ts`, the two emails in `render-email.spec.ts`.
- Throwaway stack: signup pending → login 403 → operator approves → the owner signs in; reject → 403; a shop admin, a token and no token are refused on `/signups`; setting a shop back to pending stops its access token, API token and refresh at once.
