import { describe, expect, it } from 'vitest';
import { cloudinaryUploadForm, imageFileProblem } from './image-upload';

describe('imageFileProblem', () => {
  it('accepts the image formats Cloudinary is signed for, up to 10 MB', () => {
    expect(imageFileProblem({ name: 'iPhone 15.JPG', type: 'image/jpeg', size: 2_000_000 })).toBeNull();
    expect(imageFileProblem({ name: 'a.webp', type: 'image/webp', size: 10 * 1024 * 1024 })).toBeNull();
  });

  it('names a file that is not one of those images', () => {
    expect(imageFileProblem({ name: 'manual.pdf', type: 'application/pdf', size: 1000 })).toBe(
      'manual.pdf is not a JPG, PNG, WebP, GIF or AVIF image',
    );
    // An image type Cloudinary would refuse (not in the signed formats)
    expect(imageFileProblem({ name: 'logo.svg', type: 'image/svg+xml', size: 1000 })).toBe(
      'logo.svg is not a JPG, PNG, WebP, GIF or AVIF image',
    );
  });

  it('names a file that is too large, with its size', () => {
    expect(imageFileProblem({ name: 'big.png', type: 'image/png', size: 12.5 * 1024 * 1024 })).toBe(
      'big.png is 12.5 MB; images can be at most 10 MB',
    );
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
