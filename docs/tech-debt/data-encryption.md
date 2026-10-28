# Protect sensitive data at rest

**Status:** Phases 0–2 done (2026-10-28); phases 3–4 planned · **Effort:** L

## What is stored today

| Data | Where | Today | Target |
|---|---|---|---|
| Passwords | `User.password` | bcrypt hash, cost 10 | Keep (hashing, not encryption, is correct). Optionally raise cost to 12 on next login |
| Refresh tokens | `RefreshToken.token` | SHA-256 hex digest (phase 0 ✓) | — |
| Password reset tokens | `PasswordResetToken.token` | SHA-256 hex digest (phase 0 ✓) | — |
| Store credentials | `ExternalConnection.credentials` (JSON) | Secret fields encrypted (phase 2 ✓); API responses omit them | — |
| Email | `User.email` (unique, login lookup) | **plaintext**, case-sensitive match | Encrypted + blind index (phase 3) |
| First / last name | `User.firstName`, `User.lastName` | **plaintext** | Encrypted (phase 3) |
| Tenant name, slug, domain | `Tenant` | plaintext | Keep: business identifiers; slug is used in URLs and lookups |
| Integration log payloads | `IntegrationLog.payload` | plaintext | Review: must not contain credentials or personal data (phase 4) |

A database dump or backup today exposes every user's name and email. (Tokens are
hashed — phase 0; store secrets are encrypted — phase 2.)

Fixed already: `forgot-password` no longer returns the reset token to the caller
(it allowed resetting any account by email).

## Phase 0 — hash tokens (S, no key needed) — done

Refresh and reset tokens are only ever compared, never read back, so they should be
hashed, not encrypted: store `sha256(token)` and look up by `sha256(input)`.
Done: `hashToken()` in auth-service (`token-hash.ts`) at all four create/lookup
sites; migration `20261028170000_hash_auth_tokens` hashes existing rows in place with
Postgres `sha256()` (same digest), so current sessions and pending reset links keep
working. Verified: DB holds only digests, a DB value is not a usable token, migrated
legacy session and reset link still work, re-running the migration is a no-op.

## Phase 1 — encryption building block (S) — done

- `FieldCipher` in `@app/shared`: AES-256-GCM, value stored as
  `enc:v1:<keyId>:<iv>:<tag>:<ciphertext>` (base64), so keys can rotate.
- Keys from env: `DATA_ENCRYPTION_KEYS` (`keyId:base64Key,...`) and
  `DATA_ENCRYPTION_ACTIVE_KEY`. Services that read encrypted fields refuse to start
  without them (project rule 10).
- Values without the `enc:` prefix are read as plaintext, so rows can be migrated
  gradually.
- Unit tests: round trip, tamper detection (GCM tag), unknown key id, plaintext pass-through.

Done: `FieldCipher` / `parseEncryptionKeys` in `@app/shared` (`libs/shared/src/crypto/`).
`encrypt(value, context)` binds a context string (e.g. `ExternalConnection.credentials.access_token`)
as GCM additional data, so ciphertext moved to another field fails to decrypt.
`needsRotation()` flags values under a non-active key. Keys: `npm run crypto:generate-key`
(key id defaults to `k<date>`); documented in `saas-platform/.env.example`. Nothing uses it
yet, so no service needs keys until phase 2. 12 unit tests (round trip, unique IVs, unicode,
tampered data/tag, context binding, legacy plaintext, rotation, unknown key, malformed
values, config validation without leaking key material).

## Phase 2 — connection credentials (M) — done

- Encrypt the secret fields (credential schema type `password`) inside
  `ExternalConnection.credentials`; non-secret values (shop domain, sales-channel
  config) stay readable for the UI and queries.
- One read/write path: an `ExternalConnectionRepository` (or a Prisma client
  extension for `externalConnection`) used by all 14 readers and 3 writers
  (provider metadata, Shopify service, menu sync, manual unsync, sync engine,
  sync processor, relationship builder, connection service).
- Backfill script encrypts existing rows; run once per environment.

Done: `ConnectionCredentialsService` (integration-service `providers/`) is the only
read/write path — `read()` at the 13 call sites that hand credentials to provider APIs
(the sync processor decrypts once where it loads connections), `seal()` on every write
(create, update merge, Shopify config update, which previously would have written
decrypted secrets back). Context is `ExternalConnection.credentials.<key>:<tenantId>`,
so ciphertext cannot be moved to another tenant. Instead of a manual backfill,
`CredentialsEncryptionMigration` re-seals plaintext and old-key secrets on every start
(idempotent; logs a count). integration-service and docker-compose require
`DATA_ENCRYPTION_KEYS` / `DATA_ENCRYPTION_ACTIVE_KEY`. Verified in a compose stack
(13 checks incl. independent decryption, tenant binding, update paths, startup
migration) and locally (dev keys from `.env`; the dev connection was migrated).

## Phase 3 — user personal data (M)

- `firstName`, `lastName`: encrypted columns; decrypted only in auth-service (the only
  service that reads them; the gateway gets them through `/auth/me`).
- `email`: encrypted column for display/sending, plus `emailHash` =
  HMAC-SHA256(normalised email, separate `EMAIL_INDEX_KEY`) with the unique index.
  Login, signup, forgot-password and profile update (4 lookups) query `emailHash`.
- **Decision needed:** normalising for the index (trim + lower-case) makes emails
  case-insensitive. Today `User@x.com` and `user@x.com` can be two accounts; check
  for such duplicates before migrating.
- The JWT carries `email` as a claim; tokens are signed, not encrypted. Drop the
  claim if it is not needed by the gateway.
- Migration: add columns → backfill → switch reads/writes → drop plaintext columns
  in a later deploy (backward-compatible migrations rule).

## Phase 4 — logs and payloads (S)

Audit `IntegrationLog.payload` and logger calls so they never contain credentials or
personal data; add a test that connection secrets never appear in log payloads.

## Risks

- Losing the encryption keys makes encrypted data unrecoverable: store keys in a
  secret manager with backup, never in the repo or images.
- Encrypted columns cannot be searched, sorted or filtered in SQL; only exact email
  lookup is supported (via the blind index). Any admin "search users by name" needs a
  different approach.
- Every environment (dev, CI, compose, prod) needs keys; dev gets a generated local key.

## Verification

Per phase: unit tests; compose stack shows only hashes/ciphertext in the DB columns;
login, refresh, password reset, profile update, connection create/update, sync and
manual unsync all still work; e2e suites pass.
