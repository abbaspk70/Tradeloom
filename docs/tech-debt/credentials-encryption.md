# Encrypt connection credentials at rest

**Status:** Deferred — decision (2026-10-28): keep unencrypted for now · **Effort:** M

## Problem

`ExternalConnection.credentials` (Shopify access tokens, WooCommerce secrets) is stored
as plain JSON. API responses already omit secret fields, but a database dump or backup
exposes every tenant's store credentials.

## Approach (when picked up)

- AES-256-GCM with `CREDENTIALS_ENCRYPTION_KEY` (32 bytes, base64); stored value
  `{ v: 1, iv, tag, data }`. integration-service refuses to start without the key.
- Encrypt/decrypt in one place: a repository (or Prisma client extension) for
  `externalConnection` used by all readers. Today 14 code paths read credentials
  (provider metadata, Shopify service, menu sync, manual unsync, sync engine/processor,
  relationship builder) and 3 write them.
- Non-secret settings stored in the same JSON (shop domain, sales-channel config)
  either stay readable or move to their own column.
- Backward compatible read: a value without the envelope is plaintext; a one-off
  script encrypts existing rows.

## Risks

- Losing the key makes every stored credential unrecoverable (tenants re-enter them).
- Key rotation needs a `v`-tagged envelope and a re-encrypt script.

## Verification

Unit tests for the cipher; compose stack: create/update connection, run a sync and a
manual unsync with encrypted credentials; DB shows only envelopes.
