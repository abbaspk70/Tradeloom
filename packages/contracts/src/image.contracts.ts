import { z } from 'zod';

// POST /images/upload-from-url, /images/bulk-upload-from-urls (previously unvalidated)
export const UploadFromUrlSchema = z.strictObject({
  sourceUrl: z.url(),
  folder: z.string().max(200).nullish(),
  publicId: z.string().max(200).nullish(),
});
export type UploadFromUrlBody = z.infer<typeof UploadFromUrlSchema>;

export const BulkUploadFromUrlsSchema = z.strictObject({
  items: z.array(UploadFromUrlSchema).min(1).max(100),
});
export type BulkUploadFromUrlsBody = z.infer<typeof BulkUploadFromUrlsSchema>;

// Uploads from a form go straight from the browser to Cloudinary, signed by
// image-service for the tenant's folder (docs/design/images.md, step 2)
export const IMAGE_FOLDERS = ['entities', 'nodes'] as const;
export type ImageFolder = (typeof IMAGE_FOLDERS)[number];
// The formats Cloudinary accepts for a signed upload, and the size the form allows
// (Cloudinary's free plan refuses images over 10 MB)
export const IMAGE_UPLOAD_FORMATS = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif'];
export const IMAGE_UPLOAD_MAX_BYTES = 10 * 1024 * 1024;

// POST /images/sign-upload
export const SignImageUploadSchema = z.strictObject({
  folder: z.enum(IMAGE_FOLDERS),
});
export type SignImageUploadBody = z.infer<typeof SignImageUploadSchema>;

// What the browser sends to Cloudinary with the file. The signature covers the
// folder, the formats and the time; Cloudinary refuses it after an hour.
export const SignedImageUploadSchema = z.object({
  uploadUrl: z.url(),
  apiKey: z.string(),
  timestamp: z.number().int(),
  signature: z.string(),
  folder: z.string(),
  allowedFormats: z.string(),
});
export type SignedImageUpload = z.infer<typeof SignedImageUploadSchema>;
