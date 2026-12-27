# Signups wait for approval

**Status:** Built 2026-12-23 · decided 2026-12-23 (wait for approval; approved on a screen in Tradeloom) · decided 2026-12-27: approval by hand until B7, then automatic (§ Manual approval until payments are live)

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

## Ownership

auth-service owns signups: it creates the tenant and its owner, so it also owns `Tenant.approval` (`SignupReviewService`) and the access check. tenant-service keeps the rest of the tenant (name, settings, `isActive`).

Related fix in the same change (security commit): `POST /tenants` (a tenant without a user, for anyone) and `GET /tenants/slug/:slug` (any tenant's record) were public and unused; both are super admin only now.

## Verification

- Unit: `tenant-access.spec.ts`, `signup-review.service.spec.ts`, signup and refusal cases in `auth.service.spec.ts`, `api-token.service.spec.ts`, `oauth.service.spec.ts`, the two emails in `render-email.spec.ts`.
- Throwaway stack: signup pending → login 403 → operator approves → the owner signs in; reject → 403; a shop admin, a token and no token are refused on `/signups`; setting a shop back to pending stops its access token, API token and refresh at once.
