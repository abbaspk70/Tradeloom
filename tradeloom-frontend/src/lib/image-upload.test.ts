import { describe, expect, it } from 'vitest';
import { cloudinaryUploadForm, imageFileProblem, imageThumbnail } from './image-upload';

describe('imageFileProblem', () => {
  it('accepts the image formats Cloudinary is signed for, up to 10 MB', () => {
    expect(imageFileProblem({ name: 'iPhone 15.JPG', type: 'image/jpeg', size: 2_000_000 })).toBeNull();
    expect(imageFileProblem({ name: 'a.webp', type: 'image/webp', size: 10 * 1024 * 1024 })).toBeNull();
  });

  it('names a file that is not one of those images', () => {
    expect(imageFileProblem({ name: 'manual.pdf', type: 'application/pdf', size: 1000 })).toEqual({
      key: 'notImage',
      values: { file: 'manual.pdf' },
    });
    // An image type Cloudinary would refuse (not in the signed formats)
    expect(imageFileProblem({ name: 'logo.svg', type: 'image/svg+xml', size: 1000 })).toEqual({
      key: 'notImage',
      values: { file: 'logo.svg' },
    });
  });

  it('names a file that is too large, with its size', () => {
    expect(imageFileProblem({ name: 'big.png', type: 'image/png', size: 12.5 * 1024 * 1024 })).toEqual({
      key: 'tooLarge',
      values: { file: 'big.png', size: '12.5', max: 10 },
    });
  });
});

describe('cloudinaryUploadForm', () => {
  it('sends the file with exactly the fields that were signed', () => {
    const file = new Blob(['x'], { type: 'image/png' });
    const form = cloudinaryUploadForm(
      {
        uploadUrl: 'https://api.cloudinary.com/v1_1/tradeloom/image/upload',
        apiKey: 'key',
        timestamp: 1763600000,
        signature: 'abc',
        folder: 't1/entities',
        allowedFormats: 'jpg,png',
      },
      file,
    );
    expect([...form.keys()]).toEqual(['file', 'api_key', 'timestamp', 'signature', 'folder', 'allowed_formats']);
    expect(form.get('timestamp')).toBe('1763600000');
    expect(form.get('folder')).toBe('t1/entities');
    expect(form.get('file')).toBeInstanceOf(Blob);
  });
});

describe('imageThumbnail', () => {
  const stored = 'https://res.cloudinary.com/darc3yekg/image/upload/v1769438406/tenant/entities/iphone-16e.jpg';

  it('asks Cloudinary for a cropped image twice the size, in the best format', () => {
    expect(imageThumbnail(stored, 24)).toBe(
      'https://res.cloudinary.com/darc3yekg/image/upload/c_fill,w_48,h_48,f_auto,q_auto/v1769438406/tenant/entities/iphone-16e.jpg',
    );
    expect(imageThumbnail('https://res.cloudinary.com/acc/image/upload/tenant/nodes/a.png', 32)).toBe(
      'https://res.cloudinary.com/acc/image/upload/c_fill,w_64,h_64,f_auto,q_auto/tenant/nodes/a.png',
    );
  });

  it('leaves other addresses and existing transformations alone', () => {
    expect(imageThumbnail('https://cdn.shopify.com/s/files/a.jpg', 24)).toBe('https://cdn.shopify.com/s/files/a.jpg');
    const transformed = 'https://res.cloudinary.com/acc/image/upload/w_200/v1/a.jpg';
    expect(imageThumbnail(transformed, 24)).toBe(transformed);
    expect(imageThumbnail('http://res.cloudinary.com/acc/image/upload/v1/a.jpg', 24)).toBe(
      'http://res.cloudinary.com/acc/image/upload/v1/a.jpg',
    );
  });
});
