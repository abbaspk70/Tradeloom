import { BadRequestException } from '@nestjs/common';
import type { Logger } from '@nestjs/common';
import type { ClientProxy } from '@nestjs/microservices';
import { catchError, firstValueFrom, of, timeout } from 'rxjs';
import { MESSAGE_PATTERNS } from '../constants';
import type { ImageUploadJob } from '../events/events.types';
import { getErrorMessage } from '../utils/error-message';
import { imageChange } from '../utils/images';
import { message$ } from './message-payloads';

// Cloudinary downloads the image itself; a large photo on a slow site takes a while
const IMAGE_COPY_TIMEOUT_MS = 30_000;

interface ImageTarget {
  tenantId: string;
  // Cloudinary folder under the tenant's, e.g. 'entities'
  folder: string;
  // The record's slug: a record keeps one image on Cloudinary, replaced by the next
  publicId: string;
}

/**
 * Copies an image address to Cloudinary (Cloudinary fetches it) and returns the
 * copy's address. An address that does not download or is not an image is a 400
 * naming it, so the save that sent it fails instead of storing a broken image.
 */
export async function copyImageToCloudinary(
  imageClient: ClientProxy,
  target: ImageTarget & { sourceUrl: string },
): Promise<string> {
  try {
    const uploaded = await firstValueFrom(
      message$(
        imageClient,
        MESSAGE_PATTERNS.IMAGE_UPLOAD_FROM_URL,
        target,
      ).pipe(timeout(IMAGE_COPY_TIMEOUT_MS)),
    );
    return uploaded.url;
  } catch (error) {
    throw new BadRequestException(
      `The image ${target.sourceUrl} could not be copied: ${getErrorMessage(error, 'no answer')}`,
    );
  }
}

/**
 * The image a create or update stores (`undefined`: leave the column as it is), by
 * `imageChange`: an address that is not the tenant's own image (`isOwn`) is copied
 * to Cloudinary first.
 */
export async function imageToSave(
  imageClient: ClientProxy,
  value: string | null | undefined,
  current: string | null,
  target: ImageTarget,
  isOwn: (url: string) => boolean,
): Promise<string | null | undefined> {
  const change = imageChange(value, current, isOwn);
  if (change.kind === 'keep') return undefined;
  if (change.kind === 'write') return change.image;
  return copyImageToCloudinary(imageClient, {
    ...target,
    sourceUrl: change.sourceUrl,
  });
}

/**
 * Queues a copy to Cloudinary by image-service (imports: rows cannot wait for it),
 * which writes the copy's address back while the record still has `expectedImage`.
 * Fire and forget: a failure to queue is logged, never thrown.
 */
export function queueImageUpload(
  imageClient: ClientProxy,
  logger: Pick<Logger, 'warn'>,
  job: ImageUploadJob,
): void {
  const warn = (err: unknown) =>
    logger.warn(
      `Failed to queue image upload for ${job.resourceType} ${job.resourceId}: ${getErrorMessage(err)}`,
    );
  void firstValueFrom(
    message$(imageClient, MESSAGE_PATTERNS.IMAGE_QUEUE_UPLOAD, job).pipe(
      timeout(5000),
      catchError((err) => {
        warn(err);
        return of(null);
      }),
    ),
  ).catch(warn);
}
