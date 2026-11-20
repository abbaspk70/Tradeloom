/**
 * Every stored image is on Cloudinary: a save copies any other address there first
 * (docs/design/images.md). This decides what a save does with the image it was given.
 */

/** An address served by Cloudinary (any account; step 2 of the design narrows it to the tenant's folder). */
export function isCloudinaryUrl(url: string): boolean {
  try {
    return new URL(url.trim()).hostname === 'res.cloudinary.com';
  } catch {
    return false;
  }
}

export type ImageChange =
  // Nothing sent, or the image the record already has
  | { kind: 'keep' }
  // Store as is: null clears, a Cloudinary address is stored directly
  | { kind: 'write'; image: string | null }
  // Copy to Cloudinary, then store the copy's address
  | { kind: 'copy'; sourceUrl: string };

/**
 * What a save does with an image value: `undefined` keeps the stored image, null or
 * blank clears it, the stored address keeps it, a Cloudinary address is stored, any
 * other address is copied to Cloudinary first.
 */
export function imageChange(
  value: string | null | undefined,
  current: string | null,
): ImageChange {
  if (value === undefined) return { kind: 'keep' };
  const image = value?.trim() || null;
  if (image === current) return { kind: 'keep' };
  if (image === null || isCloudinaryUrl(image)) return { kind: 'write', image };
  return { kind: 'copy', sourceUrl: image };
}
