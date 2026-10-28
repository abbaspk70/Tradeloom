import { createHash } from 'crypto';

/**
 * Refresh and password-reset tokens are stored as SHA-256 hex digests and looked
 * up by digest, so a database dump does not contain usable tokens. The tokens are
 * random UUIDs (122 bits), so an unsalted hash is sufficient.
 * Must match the backfill in migration 20261028170000_hash_auth_tokens.
 */
export function hashToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}
