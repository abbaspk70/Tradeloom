# Auth Service — CLAUDE.md

## Overview

Handles all authentication concerns: user registration, login, JWT issuance, token refresh, password reset, and the shop's people (team members and invitations, docs/design/team-members.md). A shop has many users; each email belongs to one shop, and the user who signed up is its owner.

## Port

```
4002 (TCP — internal only)
```

## Boundary

| | |
|---|---|
| **Owns** | The shop's people and sign-in: `User`, `RefreshToken`, `PasswordResetToken`, `EmailVerificationToken`, `ApiToken`, `TeamInvite`, `OAuthClient`, `OAuthAuthorizationCode`; issuing and validating JWTs. Signup creates the `Tenant` row (with the chosen plan's features and messages) in the same transaction as its first user, and the operator's approval or rejection sets its approval state; demo shops (`DemoService`, go-to-market.md M3): making them (`Tenant` approved, no people, `demoUntil`), listing them, keeping one 30 days from today (extend: never shortens, so never more than `DEMO_DAYS` past the operator's last decision) and handing them over; accepting a demo's invitation clears `demoUntil` |
| **Takes in** | TCP from the gateway only |
| **Reads, never writes** | `Plan` (billing-service's: the offered plans at signup); `BillingSettings.approveSignupsByHand` (billing-service's: whether a signup waits for the operator or for its owner's confirmed email, at signup, sign-in and confirmation); the shop's `Tenant` row for access (approved, active, `features`) on every sign-in and token check |
| **Answers (TCP)** | `DEMO_LIST` / `DEMO_CREATE` / `DEMO_HAND_OVER` (super admins, at the gateway), `AUTH_*` (signup, login, refresh, `AUTH_VALIDATE_TOKEN` for every gateway request, `AUTH_VALIDATE_API_TOKEN`, passwords, email confirmation, profile, the person's own data), `AUTH_API_TOKEN_*`, `TEAM_*`, `SIGNUP_REVIEW_*`, `OAUTH_*` |
| **Calls** | After the write commits: emails through `EmailOutbox` (`password_reset`, `team_invite`, the signup emails, `email_confirm`, `signup_review_alert`) and `tenant_signed_up` / `tenant_approved` / `demo_created` / `demo_plan_chosen` on the `billing-events` queue. No TCP calls |
| **Never** | Changes a shop's plan, features or allowance after signup (billing-service); edits the shop's profile, locations or settings (tenant-service); stores a token unhashed; logs an address, a password or a token |

## Responsibilities

- User registration (creates User + Tenant atomically); the shop waits for a super admin's approval (`SignupReviewService`, docs/design/signup-approval.md), or, with approval by hand off, for its owner to confirm the email: the confirmation approves it (`approveOnConfirmedEmail`) and `tenant_approved` starts the trial
- Shop access (`tenant-access.ts`): a shop waiting for approval, rejected or deactivated gets no session (`signIn`, 403) and its tokens stop working (`validateToken`, API tokens, OAuth)
- Shop plans: `Tenant.features` is passed on with every validated token and API token (the gateway's `@RequiresFeature` check) and with `/auth/me` (which also names the shop, `tenantName`, for the dashboard frame); the operator sets it (`SignupReviewService.setFeatures`, docs/design/chatbot.md § 1)
- Login — validates credentials, returns `accessToken` + `refreshToken`
- Token refresh — accepts a valid refresh token, issues new token pair
- Password reset — generates reset token, queues the email (Redis: the `email` queue), validates it, updates password
- Email confirmation (`EmailVerificationService`, docs/design/onboarding.md OB1): the confirm link after signup (`signup_received` while the shop waits, `email_confirm` when approved at once) and after an email change; `User.emailVerifiedAt` is also set by accepting an invitation and by a password reset
- Personal access tokens — create, list, revoke, and resolve a `tl_pat_…` token to its user and scopes (`ApiTokenService`, docs/design/content-agent.md)
- OAuth for Claude's hosted connector (`OAuthService`, docs/design/content-agent.md 4a): client registration, consent (authorization codes), code and refresh token exchange, revoke, token info
- Team — list, invite (email `team_invite`), send again, cancel, accept (creates the user, signs in), change role, remove (`TeamService`)
- Token validation for every gateway request (`AUTH_VALIDATE_TOKEN`): the signature, then the user is read, so a removed member or a changed role takes effect at once

## Source Structure

```
src/
  auth.module.ts       # Imports JwtModule (secret from JWT_SECRET, required), PrismaModule
  auth.controller.ts   # TCP message handlers (@MessagePattern)
  auth.service.ts      # Business logic — bcrypt, JWT sign, Prisma queries (spec: auth.service.spec.ts)
  token-hash.ts        # SHA-256 of refresh, reset and API tokens; only the hash is stored
  api-token.controller.ts / api-token.service.ts  # Personal access tokens (spec: api-token.service.spec.ts)
  team.controller.ts / team.service.ts  # Members and invitations (spec: team.service.spec.ts)
  my-account.service.ts  # A person's own data: the export and deleting one's own account (spec: my-account.service.spec.ts)
  team-invite-cleanup.ts  # Deletes invitations 7 days past their expiry, every 6 hours (TeamService.deleteExpired)
  oauth.controller.ts / oauth.service.ts  # Claude's hosted connector: clients, codes, tokens (spec: oauth.service.spec.ts)
  email-verification.service.ts  # The confirm link: send (one per user, replaced), verify, Send again (spec: email-verification.service.spec.ts)
  signup-review.controller.ts / signup-review.service.ts  # Signups waiting for approval, the review emails; approve queues `tenant_approved` on `billing-events` (spec: signup-review.service.spec.ts). Signup reads the chosen `Plan` (offered only), creates the tenant with its features and messages and queues `tenant_signed_up`; plans, subscriptions and the Shops list are billing-service's
  demo.controller.ts / demo.service.ts  # Demo shops: create (at most MAX_ACTIVE_DEMOS, the Demo plan's features), list (with the open hand-over), handOver (an offered plan; replaces an open invitation, TeamService.invite as Admin), extend (`demoUntil` = now + DEMO_DAYS, only later) (spec: demo.service.spec.ts)
  tenant-access.ts     # Whether a shop's people may sign in: approved and active (spec: tenant-access.spec.ts)
  main.ts              # Bootstrap — listens on TCP port 4002
```

## Key Models (Prisma)

- **User** — `id`, `email` (globally unique: one email, one shop), `password` (bcrypt, cost 10), `firstName`, `lastName`, `role` (`TENANT_ADMIN` Admin, `USER` Staff), `isOwner` (the person who signed up; one per tenant, partial unique index `User_owner_key`; always an admin, never removed or demoted), `lastLoginAt`, `tenantId`, `language` (the dashboard's language the person chose, `sv` / `en`, set with the profile, and for the owner from the signup page; null follows the browser, docs/design/languages.md; Tradeloom's emails to the person go in it, else in the shop's)
- **TeamInvite** — `email` (one open invitation per tenant and email), names, `role`, `tokenHash` (SHA-256 of 32 random bytes), `expiresAt` (7 days, `TEAM_INVITE_DAYS`), `sentAt` (Send again at most once a minute; it renews token and expiry), `invitedByUserId`; deleted when accepted or cancelled, and 7 days after it expired (`EXPIRED_INVITE_KEPT_DAYS`, `TeamInviteCleanup`: a minute after start, then every 6 hours, all shops; Send again works until then)
- **RefreshToken** — `token` (SHA-256 of a random UUID), `expiresAt` (7 days), `userId`
- **EmailVerificationToken** — `token` (SHA-256 of 32 random bytes), `expiresAt` (7 days, `EMAIL_CONFIRM_DAYS`), `createdAt` (Send again at most once a minute), `userId` (unique: a new link replaces the old); deleted when used. `User.emailVerifiedAt` says when the address was proved
- **PasswordResetToken** — `token` (SHA-256), `expiresAt` (1 hour), `used`, `userId`
- **Tenant** — created here during signup, in one transaction with its admin user; `approval` (`pending` / `approved` / `rejected`), `reviewedAt` and `features` (the plan; every feature by default) are owned here
- **ApiToken** — `tokenHash` (SHA-256 of `tl_pat_` + 32 random bytes), `prefix` (first characters, for the list), `scopes`, `expiresAt` (≤ 90 days), `lastUsedAt`, `revokedAt`, `tenantId`, `userId`; a Claude connection also has `oauthClientId`, `refreshTokenHash` and `refreshExpiresAt`
- **OAuthClient** — `clientName`, `redirectUris` (registered by Claude; not tenant data, every client is public: no secret, PKCE)
- **OAuthAuthorizationCode** — `codeHash`, `redirectUri`, `codeChallenge` (S256), `scopes`, `resource`, `expiresAt` (10 minutes), `clientId`, `tenantId`, `userId`; deleted when used

## Message Patterns

`MESSAGE_PATTERNS` in `@app/shared`:

| Pattern | Description |
|---|---|
| `AUTH_SIGNUP` | Create tenant (pending, with the features of the plan asked for: `plan`, absent = every feature; its `slug` from `companyName` with `toSlug`, numbered `-2`, `-3`, … when taken (`firstFreeSlug`), or the `companySlug` an older page sends, 409 when taken) + admin user, email every super admin (`signup_review_alert`, naming the plan), answer `{ status: 'pending', waitsFor: 'approval' | 'email' }`; with `SIGNUP_AUTO_APPROVE=true` (test stacks; pinned false on the server) approved at once with tokens |
| `DEMO_LIST` / `_CREATE` / `_HAND_OVER` / `_EXTEND` | Super admins (at the gateway): the demos with their open hand-over; make one (409 `demoLimit` at 20, `demoPlanMissing`); hand one over (404 `demoNotFound`, 400 `planNotOfferedForHandOver`); keep one 30 days from today (404 `demoNotFound`) |
| `SIGNUP_REVIEW_LIST` / `_APPROVE` / `_REJECT` / `_SET_FEATURES` | Super admins (at the gateway): signups by approval with their plan, paginated; approve (waiting or rejected; emails the owner `signup_approved` once) or reject (waiting only, 409 otherwise); set the shop's whole list of features (any state); never the reviewer's own shop (400) |
| `OWNER_SHOP_LIST` | Super admins (at the gateway): every shop, newest first, paginated, `search` and `approval`; read-only, the one list across shops (docs/design/billing.md § 1) |
| `AUTH_LOGIN` | Check credentials, return tokens |
| `AUTH_VALIDATE_TOKEN` | Verify an access token (the gateway's `JwtAuthGuard`); answers with the shop's `features` |
| `AUTH_REFRESH_TOKEN` | Exchange a refresh token for a new pair (rotation) |
| `AUTH_GET_USER` | The caller's user, without the password, with the shop's `features` (`CurrentUserResponseSchema`) |
| `AUTH_FORGOT_PASSWORD` | Create a reset token and queue the reset email (`password_reset`, `EmailOutbox`; the link opens the frontend's `/reset-password`). At most one email a minute per account: a second request within that minute sends nothing and answers the same |
| `AUTH_RESET_PASSWORD` | Use a reset token, set the password (and count the email as confirmed) |
| `AUTH_VERIFY_EMAIL` | Public: use a confirm link (400 when used, unknown or expired); sets `emailVerifiedAt`; an owner's link opens the waiting, active shop when approval by hand is off (`shopOpened: true`, `tenant_approved`) |
| `AUTH_RESEND_VERIFICATION` | Public, by address: a new confirm link, at most one a minute, nothing for an unknown or confirmed address; the answer is always the same |
| `AUTH_UPDATE_PROFILE` / `AUTH_CHANGE_PASSWORD` | The caller's own profile and password |
| `AUTH_MY_DATA` / `AUTH_DELETE_ACCOUNT` | The caller's own data as one export (no hashes), and deleting the caller's own account with their password (400 for a wrong one, the owner and the platform owner); `MyAccountService`, docs/design/personal-data.md → A person's own data |
| `AUTH_VALIDATE_API_TOKEN` | Resolve a personal access token to user, tenant, role and scopes, or null (the gateway's `JwtAuthGuard`) |
| `AUTH_API_TOKEN_CREATE` / `_FIND_ALL` / `_REVOKE` | The tenant's tokens; create returns the token once |
| `TEAM_LIST` / `_INVITE` / `_INVITE_RESEND` / `_INVITE_CANCEL` | The tenant's members and invitations (admins, at the gateway) |
| `TEAM_INVITE_INFO` / `_INVITE_ACCEPT` | Public: whose invitation a link is; accept it (creates the user with the invitation's role, deletes the invitation in the same transaction, signs in). A demo's invitation also clears `demoUntil` in that transaction, makes the person the owner and then queues `tenant_approved` |
| `OAUTH_CLIENT_REGISTER` / `_CLIENT_GET` | Register a client (redirect URIs https, or http on localhost) / read one (404) |
| `OAUTH_AUTHORIZE` | The signed-in person's Allow or Deny: a code (hash stored) or `error=access_denied`, as the redirect URL; an unregistered redirect is a 400, never a redirect |
| `OAUTH_TOKEN` | Code + PKCE verifier → a connection (`ApiToken` row, access token 1 h, refresh token 30 days); refresh rotates both. Refusals are 400 `invalid_grant: …` |
| `OAUTH_REVOKE` / `OAUTH_TOKEN_INFO` | Revoke a connection by either token / scopes, expiry and the shop's plan `features` of the calling token (the connector's bearer check; it offers the plan's tools) |
| `TEAM_MEMBER_ROLE` / `_MEMBER_REMOVE` | Change a role or remove a member (never the owner; nobody removes themselves). Removing deletes the user: sessions, API tokens and reset links go with it |

## Security Notes

- An address that has an account anywhere cannot be invited (409, without naming the shop); accepting checks again (P2002 → 409).
- Every lookup by id (members, invitations) is scoped by `tenantId`.
- `JWT_SECRET` is required: the service does not start without it (no default, root rule 10). Access tokens last 15 minutes.
- A login for an unknown e-mail runs a bcrypt comparison against a fixed hash and answers like a wrong password, so neither the answer nor its time tells whether an account exists. `forgot-password` answers the same either way, also when the email could not be queued (logged as `password_reset_email_not_queued`, never with the address). The token is never logged.
- Refresh rotation deletes the token with `deleteMany` and checks the count: of two requests with the same token, one gets new tokens and the other a 401.
- A reset token is claimed (`updateMany` where `used: false`) in the same transaction that sets the password and deletes every refresh token; a password change also ends every session, in one transaction.
- Personal access tokens: only the hash is stored, the token is returned once on creation. A token is refused when revoked, expired, or its user or tenant is inactive; stored scopes no longer known grant nothing. A tenant holds at most 20 active tokens. `lastUsedAt` is written at most every 5 minutes (best effort). Revoke is `updateMany` scoped by tenant; another tenant's token is a 404.
- OAuth: codes and both tokens are stored as hashes; a code is claimed with `deleteMany` (works once, also after a failed exchange), checked against client, redirect URI, resource and PKCE verifier, and refused for an inactive user or tenant. Refresh rotation is a conditional `updateMany` on the old hash, so of two renewals one wins. Connections do not count against the 20-token limit; revoking in Settings and removing the person end them.
- The gateway rate-limits these routes (`PASSWORD_THROTTLE`, api-gateway `throttle.ts`).

## Development

```bash
# From tradeloom-platform/
npm run start:auth:dev
```
