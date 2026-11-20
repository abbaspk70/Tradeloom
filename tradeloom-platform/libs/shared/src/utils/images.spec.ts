import { imageChange, isTenantImage, tenantImagePublicId } from './images';

const TENANT = '11111111-1111-4111-8111-111111111111';
const OWN = `https://res.cloudinary.com/tradeloom/image/upload/v1712345678/${TENANT}/entities/iphone-15.jpg`;

describe('isTenantImage', () => {
  it("accepts the tenant's folder on our account, with or without a version", () => {
    expect(isTenantImage(OWN, 'tradeloom', TENANT)).toBe(true);
    expect(isTenantImage(`  ${OWN} `, 'tradeloom', TENANT)).toBe(true);
    expect(
      isTenantImage(
        `https://res.cloudinary.com/tradeloom/image/upload/${TENANT}/nodes/abc.png`,
        'tradeloom',
        TENANT,
      ),
    ).toBe(true);
  });

  it('refuses another tenant, another account, other hosts and the bare folder', () => {
    const other = '22222222-2222-4222-8222-222222222222';
    expect(isTenantImage(OWN, 'tradeloom', other)).toBe(false);
    expect(isTenantImage(OWN, 'someone-else', TENANT)).toBe(false);
    expect(
      isTenantImage(
        OWN.replace('res.cloudinary.com', 'res.cloudinary.com.evil.example'),
        'tradeloom',
        TENANT,
      ),
    ).toBe(false);
    expect(
      isTenantImage(OWN.replace('https:', 'http:'), 'tradeloom', TENANT),
    ).toBe(false);
    expect(
      isTenantImage(
        `https://res.cloudinary.com/tradeloom/image/upload/v1/${TENANT}`,
        'tradeloom',
        TENANT,
      ),
    ).toBe(false);
    // A transformation in front of the id is not how images are stored
    expect(
      isTenantImage(
        `https://res.cloudinary.com/tradeloom/image/upload/w_200/${TENANT}/entities/a.jpg`,
        'tradeloom',
        TENANT,
      ),
    ).toBe(false);
    expect(isTenantImage('not a url', 'tradeloom', TENANT)).toBe(false);
  });

  it('accepts nothing without a configured account', () => {
    expect(isTenantImage(OWN, undefined, TENANT)).toBe(false);
    expect(isTenantImage(OWN, '', TENANT)).toBe(false);
  });
});

describe('imageChange', () => {
  const isOwn = (url: string) => isTenantImage(url, 'tradeloom', TENANT);

  it('keeps the stored image when nothing is sent or the same address is', () => {
    expect(imageChange(undefined, OWN, isOwn)).toEqual({ kind: 'keep' });
    expect(imageChange(` ${OWN}`, OWN, isOwn)).toEqual({ kind: 'keep' });
    // An older address stays until it is changed: it is not copied on every save
    expect(
      imageChange(
        'https://shop.example/a.jpg',
        'https://shop.example/a.jpg',
        isOwn,
      ),
    ).toEqual({ kind: 'keep' });
    expect(imageChange(null, null, isOwn)).toEqual({ kind: 'keep' });
    expect(imageChange('  ', null, isOwn)).toEqual({ kind: 'keep' });
  });

  it('clears for null or a blank value', () => {
    expect(imageChange(null, OWN, isOwn)).toEqual({
      kind: 'write',
      image: null,
    });
    expect(imageChange('', OWN, isOwn)).toEqual({ kind: 'write', image: null });
  });

  it("stores the tenant's own image and copies any other", () => {
    expect(imageChange(OWN, null, isOwn)).toEqual({
      kind: 'write',
      image: OWN,
    });
    expect(imageChange(' https://shop.example/b.jpg ', OWN, isOwn)).toEqual({
      kind: 'copy',
      sourceUrl: 'https://shop.example/b.jpg',
    });
    // Another account's Cloudinary image is copied, not borrowed
    expect(
      imageChange(
        'https://res.cloudinary.com/demo/image/upload/v1/sample.jpg',
        null,
        isOwn,
      ),
    ).toEqual({
      kind: 'copy',
      sourceUrl: 'https://res.cloudinary.com/demo/image/upload/v1/sample.jpg',
    });
  });
});

describe('tenantImagePublicId', () => {
  it("gives the public id of the tenant's own image, without version and extension", () => {
    expect(tenantImagePublicId(OWN, 'tradeloom', TENANT)).toBe(
      `${TENANT}/entities/iphone-15`,
    );
  });

  it('is null for anything else', () => {
    expect(tenantImagePublicId(null, 'tradeloom', TENANT)).toBeNull();
    expect(
      tenantImagePublicId('https://shop.example/a.jpg', 'tradeloom', TENANT),
    ).toBeNull();
    expect(tenantImagePublicId(OWN, 'other', TENANT)).toBeNull();
  });
});
