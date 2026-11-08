# Auth Service — CLAUDE.md

## Overview

Handles all authentication concerns: user registration, login, JWT issuance, token refresh, and password reset. Each user owns exactly one tenant (1:1 relationship).

## Port

```
4002 (TCP — internal only)
```

## Responsibilities

- User registration (creates User + Tenant atomically)
- Login — validates credentials, returns `accessToken` + `refreshToken`
- Token refresh — accepts a valid refresh token, issues new token pair
- Password reset — generates reset token, validates it, updates password
- JWT validation is done at the API Gateway level, not here

## Source Structure

```
src/
  auth.module.ts       # Imports JwtModule (secret from JWT_SECRET, required), PrismaModule
  auth.controller.ts   # TCP message handlers (@MessagePattern)
  auth.service.ts      # Business logic — bcrypt, JWT sign, Prisma queries (spec: auth.service.spec.ts)
  token-hash.ts        # SHA-256 of refresh and reset tokens; only the hash is stored
  main.ts              # Bootstrap — listens on TCP port 4002
```

## Key Models (Prisma)

- **User** — `id`, `email` (globally unique), `password` (bcrypt, cost 10), `firstName`, `lastName`, `role`, `tenantId` (1:1)
- **RefreshToken** — `token` (SHA-256 of a random UUID), `expiresAt` (7 days), `userId`
- **PasswordResetToken** — `token` (SHA-256), `expiresAt` (1 hour), `used`, `userId`
- **Tenant** — created here during signup, in one transaction with its admin user

## Message Patterns

`MESSAGE_PATTERNS` in `@app/shared`:

| Pattern | Description |
|---|---|
| `AUTH_SIGNUP` | Create tenant + admin user, return tokens |
| `AUTH_LOGIN` | Check credentials, return tokens |
| `AUTH_VALIDATE_TOKEN` | Verify an access token (the gateway's `JwtAuthGuard`) |
| `AUTH_REFRESH_TOKEN` | Exchange a refresh token for a new pair (rotation) |
| `AUTH_GET_USER` | The caller's user, without the password |
| `AUTH_FORGOT_PASSWORD` | Create a reset token (not sent yet: no mail provider; logged outside production) |
| `AUTH_RESET_PASSWORD` | Use a reset token, set the password |
| `AUTH_UPDATE_PROFILE` / `AUTH_CHANGE_PASSWORD` | The caller's own profile and password |

## Security Notes

- `JWT_SECRET` is required: the service does not start without it (no default, root rule 10). Access tokens last 15 minutes.
- A login for an unknown e-mail runs a bcrypt comparison against a fixed hash and answers like a wrong password, so neither the answer nor its time tells whether an account exists. `forgot-password` answers the same either way.
- Refresh rotation deletes the token with `deleteMany` and checks the count: of two requests with the same token, one gets new tokens and the other a 401.
- A reset token is claimed (`updateMany` where `used: false`) in the same transaction that sets the password and deletes every refresh token; a password change also ends every session, in one transaction.
- The gateway rate-limits these routes (`PASSWORD_THROTTLE`, api-gateway `throttle.ts`).

## Development

```bash
# From tradeloom-platform/
npm run start:auth:dev
```
