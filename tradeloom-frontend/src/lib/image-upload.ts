import { IMAGE_UPLOAD_FORMATS, IMAGE_UPLOAD_MAX_BYTES } from '@tradeloom/contracts';
import type { SignedImageUpload } from '@tradeloom/contracts';

const MEGABYTE = 1024 * 1024;
export const IMAGE_UPLOAD_MAX_MEGABYTES = IMAGE_UPLOAD_MAX_BYTES / MEGABYTE;

/** Why a chosen file cannot be uploaded (a message of `ui.image` with its values), or null when it can */
export type ImageFileProblem =
  | { key: 'notImage'; values: { file: string } }
  | { key: 'tooLarge'; values: { file: string; size: string; max: number } };

/** Why a chosen file cannot be uploaded as an image, or null when it can. */
export function imageFileProblem(file: { name: string; type: string; size: number }): ImageFileProblem | null {
  const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
  const isImage = file.type.startsWith('image/') && IMAGE_UPLOAD_FORMATS.includes(extension);
  if (!isImage) return { key: 'notImage', values: { file: file.name } };
  if (file.size > IMAGE_UPLOAD_MAX_BYTES) {
    return {
      key: 'tooLarge',
      values: { file: file.name, size: (file.size / MEGABYTE).toFixed(1), max: IMAGE_UPLOAD_MAX_MEGABYTES },
    };
  }
  return null;
}

/** The form Cloudinary takes for a signed upload: the file and exactly the signed fields. */
export function cloudinaryUploadForm(signed: SignedImageUpload, file: Blob): FormData {
  const form = new FormData();
  form.append('file', file);
  form.append('api_key', signed.apiKey);
  form.append('timestamp', String(signed.timestamp));
  form.append('signature', signed.signature);
  form.append('folder', signed.folder);
  form.append('allowed_formats', signed.allowedFormats);
  return form;
}

const CLOUDINARY_UPLOAD = /^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(?!.*\/upload\/)(v\d+\/.+|[^/]+\/.+)$/;

/**
 * A small version of a Cloudinary image for lists and pickers (`size` CSS pixels;
 * twice that for sharp screens): Cloudinary crops, scales and picks the format once
 * and caches it. Other addresses, and Cloudinary addresses that already carry a
 * transformation, are returned unchanged.
 */
export function imageThumbnail(url: string, size: number): string {
  const match = CLOUDINARY_UPLOAD.exec(url);
  if (!match) return url;
  const [, base, rest] = match;
  // A path step with an underscore before the version is a transformation already
  if (/^[a-z]{1,3}_[^/]*\//.test(rest)) return url;
  const pixels = size * 2;
  return `${base}c_fill,w_${pixels},h_${pixels},f_auto,q_auto/${rest}`;
}
