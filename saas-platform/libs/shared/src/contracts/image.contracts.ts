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
