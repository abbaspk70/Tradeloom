/**
 * Every stored image is the tenant's own on Cloudinary: a save copies any other
 * address there first (docs/design/images.md). This decides what a save does with
 * the image it was given.
 */

/**
 * Whether an address is an image image-service stored for this tenant: on our
 * Cloudinary account (`cloudName`) under the tenant's folder, as uploads and copies
 * are (`<tenantId>/entities/...`). Any other address, another account's or another
 * tenant's included, is copied, so a tenant never depends on an image it does not own.
 * Without a configured account nothing is the tenant's.
 */
export function isTenantImage(
  url: string,
  cloudName: string | undefined,
  tenantId: string,
): boolean {
  if (!cloudName) return false;
  let address: URL;
  try {
    address = new URL(url.trim());
  } catch {
    return false;
  }
  const prefix = `/${cloudName}/image/upload/`;
  if (
    address.protocol !== 'https:' ||
    address.hostname !== 'res.cloudinary.com' ||
    !address.pathname.startsWith(prefix)
  ) {
    return false;
  }
  const segments = address.pathname.slice(prefix.length).split('/');
  // A version segment (v1712345678) comes before the public id
  if (/^v\d+$/.test(segments[0])) segments.shift();
  return (
    segments[0] === tenantId &&
    segments.length >= 2 &&
    segments.every((segment) => segment !== '' && segment !== '..')
  );
}

/**
 * The Cloudinary public id of the tenant's own image (`<tenantId>/entities/iphone-15`,
 * without version and extension), or null for any other address.
 */
export function tenantImagePublicId(
  url: string | null | undefined,
  cloudName: string | undefined,
  tenantId: string,
): string | null {
  if (!url || !isTenantImage(url, cloudName, tenantId)) return null;
  const path = new URL(url.trim()).pathname.slice(
    `/${cloudName}/image/upload/`.length,
  );
  return path.replace(/^v\d+\//, '').replace(/\.[^./]+$/, '');
}

export type ImageChange =
  // Nothing sent, or the image the record already has
  | { kind: 'keep' }
  // Store as is: null clears, the tenant's own Cloudinary image is stored directly
  | { kind: 'write'; image: string | null }
  // Copy to Cloudinary, then store the copy's address
  | { kind: 'copy'; sourceUrl: string };

/**
 * What a save does with an image value: `undefined` keeps the stored image, null or
 * blank clears it, the stored address keeps it, the tenant's own image (`isOwn`,
 * from `isTenantImage`) is stored, any other address is copied to Cloudinary first.
 */
export function imageChange(
  value: string | null | undefined,
  current: string | null,
  isOwn: (url: string) => boolean,
): ImageChange {
  if (value === undefined) return { kind: 'keep' };
  const image = value?.trim() || null;
  if (image === current) return { kind: 'keep' };
  if (image === null || isOwn(image)) return { kind: 'write', image };
  return { kind: 'copy', sourceUrl: image };
}
