import { randomBytes } from 'crypto';
import { FieldCipher, parseEncryptionKeys } from './field-cipher';

const key = () => randomBytes(32).toString('base64');
const CONTEXT = 'ExternalConnection.credentials.access_token';

describe('FieldCipher', () => {
  const k1 = key();
  const k2 = key();
  const cipher = new FieldCipher(parseEncryptionKeys(`k1:${k1}`, 'k1'));

  it('round-trips and never stores the plaintext', () => {
    const encrypted = cipher.encrypt('shpat_secret', CONTEXT);
    expect(encrypted).toMatch(/^enc:v1:k1:/);
    expect(encrypted).not.toContain('shpat_secret');
    expect(cipher.decrypt(encrypted, CONTEXT)).toBe('shpat_secret');
  });

  it('uses a fresh IV, so equal plaintexts encrypt differently', () => {
    expect(cipher.encrypt('same', CONTEXT)).not.toBe(
      cipher.encrypt('same', CONTEXT),
    );
  });

  it('handles empty and unicode values', () => {
    for (const value of ['', 'Jörg Åström 🔑']) {
      expect(cipher.decrypt(cipher.encrypt(value, CONTEXT), CONTEXT)).toBe(
        value,
      );
    }
  });

  it('rejects tampered ciphertext or tag', () => {
    const encrypted = cipher.encrypt('shpat_secret', CONTEXT);
    const parts = encrypted.split(':');
    const flip = (s: string) => (s[0] === 'A' ? 'B' : 'A') + s.slice(1);
    const tamperedData = [...parts.slice(0, 5), flip(parts[5])].join(':');
    const tamperedTag = [...parts.slice(0, 4), flip(parts[4]), parts[5]].join(
      ':',
    );
    expect(() => cipher.decrypt(tamperedData, CONTEXT)).toThrow(
      /could not be decrypted/,
    );
    expect(() => cipher.decrypt(tamperedTag, CONTEXT)).toThrow(
      /could not be decrypted/,
    );
  });

  it('does not decrypt a value moved to another field (context binding)', () => {
    const encrypted = cipher.encrypt('shpat_secret', CONTEXT);
    expect(() => cipher.decrypt(encrypted, 'User.email')).toThrow(
      /could not be decrypted/,
    );
  });

  it('returns legacy plaintext unchanged', () => {
    expect(cipher.isEncrypted('shpat_plain')).toBe(false);
    expect(cipher.decrypt('shpat_plain', CONTEXT)).toBe('shpat_plain');
  });

  it('reads values from an old key after rotation and flags them', () => {
    const old = cipher.encrypt('shpat_secret', CONTEXT);
    const rotated = new FieldCipher(
      parseEncryptionKeys(`k1:${k1},k2:${k2}`, 'k2'),
    );
    expect(rotated.decrypt(old, CONTEXT)).toBe('shpat_secret');
    expect(rotated.needsRotation(old)).toBe(true);
    const fresh = rotated.encrypt('shpat_secret', CONTEXT);
    expect(fresh).toMatch(/^enc:v1:k2:/);
    expect(rotated.needsRotation(fresh)).toBe(false);
  });

  it('fails clearly for a key id that is not configured', () => {
    const other = new FieldCipher(parseEncryptionKeys(`k2:${k2}`, 'k2'));
    expect(() => other.decrypt(cipher.encrypt('x', CONTEXT), CONTEXT)).toThrow(
      /'k1' is not configured/,
    );
  });

  it('rejects malformed encrypted values', () => {
    expect(() => cipher.decrypt('enc:v1:k1:abc', CONTEXT)).toThrow(/malformed/);
  });
});

describe('parseEncryptionKeys', () => {
  it('requires the variables, valid ids, 32-byte keys and a known active key', () => {
    expect(() => parseEncryptionKeys(undefined, 'k1')).toThrow(
      /DATA_ENCRYPTION_KEYS is not set/,
    );
    expect(() => parseEncryptionKeys(`bad id:${key()}`, 'bad id')).toThrow(
      /invalid key id/,
    );
    expect(() =>
      parseEncryptionKeys(`k1:${randomBytes(16).toString('base64')}`, 'k1'),
    ).toThrow(/must be 32 bytes/);
    expect(() => parseEncryptionKeys(`k1:${key()},k1:${key()}`, 'k1')).toThrow(
      /duplicate key id/,
    );
    expect(() => parseEncryptionKeys(`k1:${key()}`, 'k2')).toThrow(
      /must name one of the key ids/,
    );
  });

  it('never puts key material in error messages', () => {
    const secret = randomBytes(16).toString('base64');
    try {
      parseEncryptionKeys(`k1:${secret}`, 'k1');
    } catch (error) {
      expect((error as Error).message).not.toContain(secret);
    }
  });

  it('builds from the environment', () => {
    const c = FieldCipher.fromEnv({
      DATA_ENCRYPTION_KEYS: `k1:${key()}`,
      DATA_ENCRYPTION_ACTIVE_KEY: 'k1',
    });
    expect(c.decrypt(c.encrypt('x', CONTEXT), CONTEXT)).toBe('x');
    expect(() => FieldCipher.fromEnv({})).toThrow(
      /DATA_ENCRYPTION_KEYS is not set/,
    );
  });
});
