import { normalizeShopDomain } from './shop-domain';

describe('normalizeShopDomain', () => {
  it.each([
    ['my-store.myshopify.com', 'my-store.myshopify.com'],
    ['https://My-Store.myshopify.com/', 'my-store.myshopify.com'],
    ['  essential-10012.myshopify.com ', 'essential-10012.myshopify.com'],
  ])('accepts %s', (raw, expected) => {
    expect(normalizeShopDomain(raw)).toBe(expected);
  });

  it.each([
    'evil.example.com',
    'my-store.myshopify.com.evil.com',
    'internal-service:8443',
    '169.254.169.254',
    'store.myshopify.com/admin',
    '',
    undefined,
  ])('rejects %s', (raw) => {
    expect(normalizeShopDomain(raw)).toBeNull();
  });
});
