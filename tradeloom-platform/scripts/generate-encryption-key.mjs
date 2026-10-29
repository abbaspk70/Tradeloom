#!/usr/bin/env node
// Prints a new DATA_ENCRYPTION_KEYS entry: <keyId>:<32 random bytes, base64>.
// Usage: npm run crypto:generate-key [-- <keyId>]   (default key id: k<yyyymmdd>)
// Store keys in a secret manager; losing a key makes data encrypted with it unreadable.
import { randomBytes } from 'node:crypto';

const keyId =
  process.argv[2] ??
  `k${new Date().toISOString().slice(0, 10).replaceAll('-', '')}`;
if (!/^[A-Za-z0-9_-]{1,32}$/.test(keyId)) {
  console.error(
    'Key id may only contain letters, digits, _ or - (max 32 chars)',
  );
  process.exit(1);
}
console.log(`${keyId}:${randomBytes(32).toString('base64')}`);
