import { imageChange, isCloudinaryUrl } from './images';

const CLOUDINARY =
  'https://res.cloudinary.com/demo/image/upload/v1/t1/entities/iphone-15.jpg';

describe('isCloudinaryUrl', () => {
  it('accepts Cloudinary delivery addresses only', () => {
    expect(isCloudinaryUrl(CLOUDINARY)).toBe(true);
    expect(isCloudinaryUrl(`  ${CLOUDINARY} `)).toBe(true);
    // The old substring check let these through without a copy
    expect(isCloudinaryUrl('https://shop.example/cloudinary.com/a.jpg')).toBe(
      false,
    );
    expect(
      isCloudinaryUrl('https://res.cloudinary.com.evil.example/a.jpg'),
    ).toBe(false);
    expect(isCloudinaryUrl('not a url')).toBe(false);
  });
});

describe('imageChange', () => {
  it('keeps the stored image when nothing is sent or the same address is', () => {
    expect(imageChange(undefined, CLOUDINARY)).toEqual({ kind: 'keep' });
    expect(imageChange(` ${CLOUDINARY}`, CLOUDINARY)).toEqual({ kind: 'keep' });
    expect(
      imageChange('https://shop.example/a.jpg', 'https://shop.example/a.jpg'),
    ).toEqual({ kind: 'keep' });
    expect(imageChange(null, null)).toEqual({ kind: 'keep' });
    expect(imageChange('  ', null)).toEqual({ kind: 'keep' });
  });

  it('clears for null or a blank value', () => {
    expect(imageChange(null, CLOUDINARY)).toEqual({
      kind: 'write',
      image: null,
    });
    expect(imageChange('', CLOUDINARY)).toEqual({ kind: 'write', image: null });
  });

  it('stores a Cloudinary address and copies any other', () => {
    expect(imageChange(CLOUDINARY, null)).toEqual({
      kind: 'write',
      image: CLOUDINARY,
    });
    expect(imageChange(' https://shop.example/b.jpg ', CLOUDINARY)).toEqual({
      kind: 'copy',
      sourceUrl: 'https://shop.example/b.jpg',
    });
  });
});
