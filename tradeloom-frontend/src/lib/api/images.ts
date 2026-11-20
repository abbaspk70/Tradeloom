import { z } from 'zod';
import * as Contracts from '@tradeloom/contracts';
import type { ImageFolder } from '@tradeloom/contracts';
import { cloudinaryUploadForm } from '@/lib/image-upload';
import { fetchParsed } from './client';

// Cloudinary's answer to an upload: the address to store, or why it refused
const CloudinaryUploadAnswerSchema = z.union([
  z.object({ secure_url: z.url() }),
  z.object({ error: z.object({ message: z.string() }) }),
]);

export const imageApi = {
  // Permission to upload one image into the tenant's folder (image-service signs it)
  signUpload: (token: string, folder: ImageFolder) =>
    fetchParsed(Contracts.SignedImageUploadSchema, '/images/sign-upload', {
      method: 'POST',
      token,
      body: JSON.stringify({ folder }),
    }),

  /**
   * Uploads a file straight to Cloudinary (it never passes our servers) and returns
   * the image's address, which the form then saves on its record.
   */
  upload: async (token: string, folder: ImageFolder, file: File): Promise<string> => {
    const signed = await imageApi.signUpload(token, folder);
    const response = await fetch(signed.uploadUrl, { method: 'POST', body: cloudinaryUploadForm(signed, file) });
    const answer = CloudinaryUploadAnswerSchema.safeParse(await response.json().catch(() => null));
    if (!answer.success) throw new Error(`The image could not be uploaded: status ${response.status}`);
    if ('error' in answer.data) throw new Error(`The image could not be uploaded: ${answer.data.error.message}`);
    return answer.data.secure_url;
  },
};
