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
  auth.module.ts       # Imports JwtModule, PrismaModule
  auth.controller.ts   # TCP message handlers (@MessagePattern)
  auth.service.ts      # Business logic — bcrypt, JWT sign, Prisma queries
  main.ts              # Bootstrap — listens on TCP port 4002
```

## Key Models (Prisma)

- **User** — `id`, `email` (globally unique), `password` (bcrypt), `firstName`, `lastName`, `role`, `tenantId` (unique — 1:1)
- **RefreshToken** — `token` (hashed), `expiresAt`, `userId`
- **PasswordResetToken** — `token`, `expiresAt`, `used`, `userId`
- **Tenant** — created in auth-service during registration (1:1 with User)

## Message Patterns

Patterns are defined in `@app/shared` constants. Examples:

| Pattern              | Description                          |
|----------------------|--------------------------------------|
| `AUTH.REGISTER`      | Create user + tenant, return tokens  |
| `AUTH.LOGIN`         | Validate credentials, return tokens  |
| `AUTH.REFRESH`       | Exchange refresh token for new pair  |
| `AUTH.LOGOUT`        | Revoke refresh token                 |
| `AUTH.RESET_REQUEST` | Generate password reset link/token   |
| `AUTH.RESET_CONFIRM` | Validate token, set new password     |
| `AUTH.VALIDATE_USER` | Used by JwtAuthGuard at the gateway  |

## Security Notes

- Passwords are hashed with **bcrypt** (salt rounds from env)
- Refresh tokens are stored hashed in DB
- `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` must differ
- Access token TTL: `JWT_ACCESS_EXPIRY` (e.g. `15m`)
- Refresh token TTL: `JWT_REFRESH_EXPIRY` (e.g. `7d`)

## Key Environment Variables

```
JWT_ACCESS_SECRET
JWT_ACCESS_EXPIRY
JWT_REFRESH_SECRET
JWT_REFRESH_EXPIRY
BCRYPT_SALT_ROUNDS
```

## Development

```bash
# From tradeloom-platform/
npm run start:auth:dev
```
