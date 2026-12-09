import { randomBytes } from 'crypto';
import { FieldCipher, parseEncryptionKeys } from '@app/shared';
import type { ProviderRegistry } from './provider.registry';
import { SHOPIFY_CREDENTIAL_SCHEMA } from './shopify/shopify.constants';
import { ConnectionCredentialsService } from './connection-credentials.service';

// The service imports ProviderRegistry for DI, which pulls in jsdom (ESM-only deps)
jest.mock('./shopify/html-to-richtext.util', () => ({
  htmlToShopifyRichText: jest.fn(),
}));

// ProviderRegistry is only imported as a type; the stub supplies real schemas
const registry = {
  getCredentialSchema: (provider: string) =>
    provider === 'shopify' ? SHOPIFY_CREDENTIAL_SCHEMA : null,
} as unknown as ProviderRegistry;

const k1 = randomBytes(32).toString('base64');
const k2 = randomBytes(32).toString('base64');
const withKeys = (keys: string, active: string) => {
  process.env.DATA_ENCRYPTION_KEYS = keys;
  process.env.DATA_ENCRYPTION_ACTIVE_KEY = active;
  return new ConnectionCredentialsService(registry);
};
const plain = {
  shop_domain: 'x.myshopify.com',
  access_token: 'shpat_secret',
  sales_channel_ids: ['gid://shopify/Publication/1'],
};

describe('ConnectionCredentialsService', () => {
  it('refuses to start without encryption keys', () => {
    delete process.env.DATA_ENCRYPTION_KEYS;
    expect(() => new ConnectionCredentialsService(registry)).toThrow(
      /DATA_ENCRYPTION_KEYS/,
    );
  });

  it('encrypts only secret fields and reads them back', () => {
    const service = withKeys(`k1:${k1}`, 'k1');
    const sealed = service.seal('t1', 'shopify', plain);
    expect(sealed.access_token).toMatch(/^enc:v1:k1:/);
    expect(sealed.shop_domain).toBe('x.myshopify.com');
    expect(sealed.sales_channel_ids).toEqual(plain.sales_channel_ids);
    expect(
      service.read({
        tenantId: 't1',
        provider: 'shopify',
        credentials: sealed as never,
      }),
    ).toEqual(plain);
  });

  it('gives store credentials only for a switched-on connection', () => {
    const service = withKeys(`k1:${k1}`, 'k1');
    const connection = {
      tenantId: 't1',
      provider: 'shopify' as const,
      credentials: service.seal('t1', 'shopify', plain) as never,
    };
    expect(service.forStore({ ...connection, isActive: true })).toEqual(plain);
    expect(() => service.forStore({ ...connection, isActive: false })).toThrow(
      /shopify connection is switched off/,
    );
  });

  it('does not double-encrypt and leaves blanks alone', () => {
    const service = withKeys(`k1:${k1}`, 'k1');
    const sealed = service.seal('t1', 'shopify', plain);
    expect(service.seal('t1', 'shopify', sealed)).toEqual(sealed);
    expect(service.seal('t1', 'shopify', { access_token: '' })).toEqual({
      access_token: '',
    });
  });

  it('binds ciphertext to the tenant', () => {
    const service = withKeys(`k1:${k1}`, 'k1');
    const sealed = service.seal('t1', 'shopify', plain);
    expect(() =>
      service.read({
        tenantId: 't2',
        provider: 'shopify',
        credentials: sealed as never,
      }),
    ).toThrow(/could not be decrypted/);
  });

  it('treats every string as secret for providers without a schema (none in the stub for woocommerce)', () => {
    const service = withKeys(`k1:${k1}`, 'k1');
    const sealed = service.seal('t1', 'woocommerce', {
      api_key: 'k',
      region: 'eu',
      retries: 3,
    });
    expect(sealed.api_key).toMatch(/^enc:v1:/);
    expect(sealed.region).toMatch(/^enc:v1:/);
    expect(sealed.retries).toBe(3);
  });

  it('reads legacy plaintext and flags it (and old-key values) for resealing', () => {
    const service = withKeys(`k1:${k1},k2:${k2}`, 'k2');
    const legacy = {
      tenantId: 't1',
      provider: 'shopify' as const,
      credentials: plain as never,
    };
    expect(service.read(legacy)).toEqual(plain);
    expect(service.needsResealing(legacy)).toBe(true);

    const oldKey = new FieldCipher(parseEncryptionKeys(`k1:${k1}`, 'k1'));
    const underK1 = {
      tenantId: 't1',
      provider: 'shopify' as const,
      credentials: {
        ...plain,
        access_token: oldKey.encrypt(
          'shpat_secret',
          'ExternalConnection.credentials.access_token:t1',
        ),
      } as never,
    };
    expect(service.needsResealing(underK1)).toBe(true);
    const resealed = service.reseal(underK1);
    expect(resealed.access_token).toMatch(/^enc:v1:k2:/);
    expect(
      service.needsResealing({ ...underK1, credentials: resealed as never }),
    ).toBe(false);
  });
});
