import { IMAGE_UPLOAD_FORMATS, IMAGE_UPLOAD_MAX_BYTES } from '@tradeloom/contracts';
import type { SignedImageUpload } from '@tradeloom/contracts';

const MEGABYTE = 1024 * 1024;

/** Why a chosen file cannot be uploaded as an image, or null when it can. */
export function imageFileProblem(file: { name: string; type: string; size: number }): string | null {
  const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
  const isImage = file.type.startsWith('image/') && IMAGE_UPLOAD_FORMATS.includes(extension);
  if (!isImage) {
    return `${file.name} is not a JPG, PNG, WebP, GIF or AVIF image`;
  }
  if (file.size > IMAGE_UPLOAD_MAX_BYTES) {
    const size = (file.size / MEGABYTE).toFixed(1);
    return `${file.name} is ${size} MB; images can be at most ${IMAGE_UPLOAD_MAX_BYTES / MEGABYTE} MB`;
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
