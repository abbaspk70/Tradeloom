import type { Logger } from '@nestjs/common';
import type { ClientProxy } from '@nestjs/microservices';
import { catchError, firstValueFrom, of, timeout } from 'rxjs';
import { MESSAGE_PATTERNS } from '../constants';
import type { ImageUploadJob } from '../events/events.types';
import { getErrorMessage } from '../utils/error-message';
import { message$ } from './message-payloads';

/**
 * Queue an image for upload to Cloudinary by image-service, which writes the
 * hosted URL back to the record. Nothing to do for an empty URL or one already on
 * Cloudinary. Fire and forget: a failure to queue is logged, never thrown.
 */
export function queueImageUpload(
  imageClient: ClientProxy,
  logger: Pick<Logger, 'warn'>,
  job: Omit<ImageUploadJob, 'sourceUrl'> & {
    sourceUrl: string | null | undefined;
  },
): void {
  const imageUrl = job.sourceUrl;
  if (!imageUrl || imageUrl.trim() === '') {
    return;
  }

  // If it's already a Cloudinary URL, don't re-upload
  if (
    imageUrl.includes('cloudinary.com') ||
    imageUrl.includes('res.cloudinary')
  ) {
    return;
  }

  const warn = (err: unknown) =>
    logger.warn(
      `Failed to queue image upload for ${job.resourceType} ${job.resourceId}: ${getErrorMessage(err)}`,
    );
  void firstValueFrom(
    message$(imageClient, MESSAGE_PATTERNS.IMAGE_QUEUE_UPLOAD, {
      ...job,
      sourceUrl: imageUrl,
    }).pipe(
      timeout(5000),
      catchError((err) => {
        warn(err);
        return of(null);
      }),
    ),
  ).catch(warn);
}
