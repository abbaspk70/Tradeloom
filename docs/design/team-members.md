# Team members: several people per shop

Status: approved 2026-12-08 (Staff edits directly; integrations admin-only). **Built 2026-12-08**, live (the Team tab on the server).

## Why

The shop wants Claude, through the hosted connector, to be usable by more than one person: from claude.ai, the phone, another person's computer ([content-agent.md](content-agent.md) → 4a). Signing in to the connector is signing in to Tradeloom, and Tradeloom has exactly one user per shop (`User.tenantId @unique`, set up at signup as the owner). Anyone else would have to use the owner's login: nobody's access could be removed alone, and drafts and approvals could not say who made them.

Decided 2026-12-08: team members first, then the hosted connector, then repair drafts (prices, texts). Approval stays in Tradeloom → Drafts (option A); the connector never approves.

## What changes for the shop

- **Settings → Team** (admins): the shop's people with name, email, role and last sign-in; **Invite** (email, first name, last name, role); change a role; remove someone. Pending invites listed with **Send again** and **Cancel**.
- **The invite email** (Tradeloom's own, English, like the password reset): "<name> invited you to <shop> on Tradeloom", a link that works for 7 days, once.
- **Accept page** `/accept-invite?token=…`: the person chooses a password (twice) and is signed in. Name and email are already set by the invite; they can change the name later in Settings → Profile.
- Everyone signs in on the same login page. The person's account belongs to that one shop.

## Roles

Two roles, the existing enum values; the screens call them **Admin** and **Staff**.

| | Admin (`tenant_admin`) | Staff (`user`) |
|---|---|---|
| Entities, pages, services, prices, trade-in (incl. requests), imports and exports | yes | yes |
| Draft with Claude (connector) | yes | yes |
| Approve or reject change sets | yes | no (sees them) |
| Settings: business, locations, emails, content guidelines | edit | view |
| Integrations: connections, mapping sets, sync targets, collection rule templates, manual sync and unsync, menu sync, Shopify unused files | yes | **no (new)** |
| Settings → Team, API tokens, Image storage deletes | yes | no |

Today a `user` can already do everything not marked `@Roles` (20 routes are). Nobody has that role yet, so the new limits break no one. The integrations area becomes admin-only because one wrong mapping or manual sync changes the whole live store; the sidebar hides what a role cannot use. `super_admin` stays as it is (Tradeloom's own operator, not part of a shop).

**The owner:** the person who signed up. Always an admin, cannot be removed or demoted, and is the only one who can hand ownership on (later, not built now). A shop always keeps at least one admin.

## Design

### Data (auth-service, migration)

- `User.tenantId`: drop `@unique`, add `@@index([tenantId])`. `Tenant.owner User?` becomes `Tenant.users User[]`; the owner is `User.isOwner` (a partial unique index `User_owner_key` allows one per tenant; the migration `20261208150000_team_members` marks every existing user, each the only one of its shop). New users default to `USER`.
- `User.email` stays globally unique: one email, one shop, so login needs no shop picker. A person in two shops uses two addresses (revisit when a real case appears).
- `User.lastLoginAt` (written on login).
- New `TeamInvite`: `tenantId`, `email`, `firstName`, `lastName`, `role`, `tokenHash` (SHA-256, `token-hash.ts`), `expiresAt` (7 days), `sentAt`, `invitedByUserId`, `createdAt`. Accepting or cancelling deletes it, so `@@unique([tenantId, email])` is the one open invite per tenant and email; an address that already has an account anywhere is refused (409, without saying which shop). Send again renews token and expiry, at most once a minute.

### auth-service (owns users, sessions, invites)

- `TeamService`: `list(tenantId)` (members and open invites), `invite(tenantId, actor, dto)`, `resend`, `cancel`, `info(token)`, `accept(token, password)` (claims the invite with `deleteMany` on its id and hash, creates the user, one transaction; then signs in), `changeRole(tenantId, actor, userId, role)`, `remove(tenantId, actor, userId)`. Every lookup by id is scoped by `tenantId`; the owner cannot be demoted or removed (400), so a shop always keeps an admin; nobody removes themselves.
- Remove deletes the user: sessions (refresh tokens), API tokens and reset tokens go with it (`Cascade`, already). Change sets keep `createdByUserId` / `decidedByUserId` and show "a removed member".
- **Role changes and removals take effect at once.** Today `validateToken` only checks the JWT's signature, so a removed person would keep working for up to 15 minutes with the old role. `AUTH_VALIDATE_TOKEN` reads the user (active, role, tenant) by id; one indexed query per request.
- Invite emails: a new Tradeloom kind `team_invite` (`TRADELOOM_EMAIL_KINDS`), queued with `EmailOutbox` after the invite is saved, like `password_reset`.

### Gateway

- `GET /team` (members and invites; admins), `POST /team/invites`, `POST /team/invites/:id/resend`, `DELETE /team/invites/:id`, `PUT /team/members/:id/role`, `DELETE /team/members/:id` (admins). `POST /team/invites/lookup` (public: shop name and person for the accept page; the token in the body keeps it out of access logs), `POST /team/invites/accept` (public); both `PASSWORD_THROTTLE`. Bodies and responses in `packages/contracts` (`team.contracts.ts`).
- `@Roles(...ADMIN_ROLES)` on every `/integrations/*` controller; the three reads the content agent uses (sync-resources list, product count, menu preview) override it with `ALL_ROLES`, so Staff can draft with Claude.
- A missing role is now **403** (was 401, which made the frontend renew the session and retry).
- None of these routes open to API tokens.

### Frontend

- Settings → Team tab (admins; others do not see it), invite modal, role select, remove with confirmation.
- `/accept-invite` page (like `/reset-password`: token read once and dropped from the address bar).
- Sidebar and buttons hide what Staff cannot use (`user.role` from `AuthContext`); the API is the real check.

## Not now

- Shop picker for one email in several shops; ownership transfer; more roles (e.g. read-only); per-person permissions; two-factor sign-in. Each is added when a real need appears.

## Verification (2026-12-08)

Unit specs: `team.service.spec.ts` (16: hashed token emailed, 7 days, address in use, second invite, queue failure keeps the invite, resend renews and waits a minute, another tenant 404, accept with the invitation's role and never as owner, two accepts create one account, expired or unknown link, P2002 → 409, owner protected, removing yourself refused) and `validateToken` in `auth.service.spec.ts` (role read live, removed or deactivated user refused, tenant mismatch, bad signature without a read). Throwaway stack with a mail catcher, 55 API checks: the invitation email from Tradeloom with the shop and inviter; the token stored hashed only; second invite and an address with an account 409 (shop not named); `SUPER_ADMIN` and unknown keys 400; another shop sees none and gets 404 on resend, cancel, role and remove; lookup, short password 400, accept signs in, a used link 400; Staff refused (403) on the team, tokens, connections, mapping sets, manual sync, logs, approval and guidelines, allowed on sync-resources, product counts, entities, pages, services and catalogue edits; promotion and demotion work at once on the same access token; the owner neither demoted nor removed; a removed member refused at once, their session not renewed, their login refused; an expired link 400, Send again renews it and voids the old link, a cancelled link 400. Browser, 12 checks: the Team tab (owner fixed, invite, invitation listed), the accept page (token dropped from the address bar, greeting, mismatch refused, signed in), Staff without Integrations, Team and API tokens, the role select, no console errors.

## Steps

1. Migration (users per tenant, owner, invites, last login) and auth-service `TeamService` with specs; `validateToken` reads the user.
2. Gateway routes and contracts; integrations admin-only.
3. The invite email (`team_invite`) in notification-service.
4. Settings → Team and `/accept-invite`; sidebar by role.
5. Throwaway stack security run: another shop's members and invites (404), Staff refused on team, tokens, integrations and approval (401), a removed member and a demoted admin refused at once, owner and last admin protected, an invite used twice or expired refused, an address already in use refused, the invite email in the mail catcher.
6. Deploy; the shop invites its first member.

About 3 days.

## Decided with the shop (2026-12-08)

1. Staff edits prices and services directly in the screens, as today; the shop chooses who gets Staff.
2. Integrations are admin-only for Staff, as in the table.
