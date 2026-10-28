import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';

/**
 * Field-level encryption for sensitive values at rest (docs/tech-debt/data-encryption.md).
 *
 * AES-256-GCM with a random 96-bit IV per value. Stored format:
 *   enc:v1:<keyId>:<iv>:<authTag>:<ciphertext>   (base64url parts)
 * - keyId lets keys rotate: old values stay readable, new ones use the active key.
 * - context (e.g. 'ExternalConnection.credentials.access_token') is bound as GCM
 *   additional data, so a value copied into another field does not decrypt.
 * - Values without the `enc:` prefix are treated as legacy plaintext and returned
 *   unchanged, so existing rows can be migrated gradually.
 */

const PREFIX = 'enc:v1:';
const KEY_BYTES = 32;
const IV_BYTES = 12;
const KEY_ID_PATTERN = /^[A-Za-z0-9_-]{1,32}$/;

export const ENCRYPTION_KEYS_ENV = 'DATA_ENCRYPTION_KEYS';
export const ACTIVE_KEY_ENV = 'DATA_ENCRYPTION_ACTIVE_KEY';

export interface FieldCipherKeys {
  activeKeyId: string;
  keys: ReadonlyMap<string, Buffer>;
}

/**
 * Parses `keyId:base64Key,keyId:base64Key` (each key 32 bytes) and the active key id.
 * Throws a descriptive error for anything malformed — never logs key material.
 */
export function parseEncryptionKeys(
  spec: string | undefined,
  activeKeyId: string | undefined,
): FieldCipherKeys {
  if (!spec?.trim()) {
    throw new Error(
      `${ENCRYPTION_KEYS_ENV} is not set (format: keyId:base64Key[,keyId:base64Key]). ` +
        'Generate one with `npm run crypto:generate-key`.',
    );
  }
  const keys = new Map<string, Buffer>();
  for (const entry of spec
    .split(',')
    .map((e) => e.trim())
    .filter(Boolean)) {
    const separator = entry.indexOf(':');
    const keyId = separator > 0 ? entry.slice(0, separator) : '';
    if (!KEY_ID_PATTERN.test(keyId)) {
      throw new Error(
        `${ENCRYPTION_KEYS_ENV}: invalid key id in an entry (use letters, digits, _ or -)`,
      );
    }
    const key = Buffer.from(entry.slice(separator + 1), 'base64');
    if (key.length !== KEY_BYTES) {
      throw new Error(
        `${ENCRYPTION_KEYS_ENV}: key '${keyId}' must be ${KEY_BYTES} bytes (got ${key.length})`,
      );
    }
    if (keys.has(keyId)) {
      throw new Error(`${ENCRYPTION_KEYS_ENV}: duplicate key id '${keyId}'`);
    }
    keys.set(keyId, key);
  }
  if (!activeKeyId || !keys.has(activeKeyId)) {
    throw new Error(
      `${ACTIVE_KEY_ENV} must name one of the key ids in ${ENCRYPTION_KEYS_ENV}`,
    );
  }
  return { activeKeyId, keys };
}

export class FieldCipher {
  constructor(private readonly config: FieldCipherKeys) {}

  /** Builds a cipher from DATA_ENCRYPTION_KEYS / DATA_ENCRYPTION_ACTIVE_KEY; throws if missing. */
  static fromEnv(env: NodeJS.ProcessEnv = process.env): FieldCipher {
    return new FieldCipher(
      parseEncryptionKeys(env[ENCRYPTION_KEYS_ENV], env[ACTIVE_KEY_ENV]),
    );
  }

  isEncrypted(value: string): boolean {
    return value.startsWith(PREFIX);
  }

  encrypt(plaintext: string, context: string): string {
    const keyId = this.config.activeKeyId;
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv('aes-256-gcm', this.key(keyId), iv);
    cipher.setAAD(Buffer.from(context, 'utf8'));
    const ciphertext = Buffer.concat([
      cipher.update(plaintext, 'utf8'),
      cipher.final(),
    ]);
    const tag = cipher.getAuthTag();
    return `${PREFIX}${keyId}:${iv.toString('base64url')}:${tag.toString('base64url')}:${ciphertext.toString('base64url')}`;
  }

  /** Decrypts an `enc:v1:` value; legacy plaintext is returned unchanged. */
  decrypt(value: string, context: string): string {
    if (!this.isEncrypted(value)) {
      return value;
    }
    const parts = value.slice(PREFIX.length).split(':');
    if (parts.length !== 4) {
      throw new Error('Encrypted value is malformed');
    }
    const [keyId, iv, tag, ciphertext] = parts;
    const decipher = createDecipheriv(
      'aes-256-gcm',
      this.key(keyId),
      Buffer.from(iv, 'base64url'),
    );
    decipher.setAAD(Buffer.from(context, 'utf8'));
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    try {
      return Buffer.concat([
        decipher.update(Buffer.from(ciphertext, 'base64url')),
        decipher.final(),
      ]).toString('utf8');
    } catch {
      // Wrong key, wrong context or tampered data — GCM authentication failed
      throw new Error(
        `Encrypted value could not be decrypted (context '${context}')`,
      );
    }
  }

  /** True for values encrypted with a key other than the active one (re-encrypt them). */
  needsRotation(value: string): boolean {
    return (
      this.isEncrypted(value) &&
      !value.startsWith(`${PREFIX}${this.config.activeKeyId}:`)
    );
  }

  private key(keyId: string): Buffer {
    const key = this.config.keys.get(keyId);
    if (!key) {
      throw new Error(
        `Encryption key '${keyId}' is not configured in ${ENCRYPTION_KEYS_ENV}`,
      );
    }
    return key;
  }
}
