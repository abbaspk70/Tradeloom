import {
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';
import {
  ClientProxy,
  ClientProxyFactory,
  Transport,
} from '@nestjs/microservices';
import { ConfigService } from '@nestjs/config';
import { Worker, Queue, type Job } from 'bullmq';
import {
  IMAGE_UPLOAD_QUEUE,
  REDIS_CONFIG,
  DEFAULT_JOB_OPTIONS,
  MESSAGE_PATTERNS,
  getErrorMessage,
  getErrorStack,
  message$,
  runInJobContext,
  withCorrelationId,
  alertOnFinalFailure,
} from '@app/shared';
import type {
  ImageCopyFailure,
  ImageCopyFailureQuery,
  ImageUploadJob,
} from '@app/shared';
import { ImageService } from './image.service';
import { firstValueFrom, timeout, catchError } from 'rxjs';
import { of } from 'rxjs';

const IMAGE_COPY_ATTEMPTS = 3;
const FAILED_COPY_KEPT_SECONDS = 30 * 24 * 60 * 60;
// Failed jobs read per request (all tenants share the queue) and listed per tenant
const FAILED_COPIES_READ = 1000;
const COPY_FAILURES_LISTED = 100;

/**
 * ImageQueueService
 *
 * Processes async image upload jobs from the queue.
 * When an image is uploaded successfully, it updates the corresponding resource.
 */
@Injectable()
export class ImageQueueService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ImageQueueService.name);
  private worker: Worker<ImageUploadJob>;
  private queue: Queue;
  private entityClient: ClientProxy;
  private nodeClient: ClientProxy;

  constructor(
    private readonly imageService: ImageService,
    private readonly configService: ConfigService,
  ) {
    const connection = {
      host: REDIS_CONFIG.host,
      port: REDIS_CONFIG.port,
      password: REDIS_CONFIG.password,
    };

    this.queue = new Queue(IMAGE_UPLOAD_QUEUE, { connection });

    // Create clients for entity and node services
    this.entityClient = ClientProxyFactory.create({
      transport: Transport.TCP,
      options: {
        host:
          this.configService.get<string>('ENTITY_SERVICE_HOST') || 'localhost',
        port: parseInt(
          this.configService.get<string>('ENTITY_SERVICE_PORT') || '4003',
          10,
        ),
      },
    });

    this.nodeClient = ClientProxyFactory.create({
      transport: Transport.TCP,
      options: {
        host:
          this.configService.get<string>('NODE_SERVICE_HOST') || 'localhost',
        port: parseInt(
          this.configService.get<string>('NODE_SERVICE_PORT') || '4004',
          10,
        ),
      },
    });
  }

  onModuleInit() {
    const connection = {
      host: REDIS_CONFIG.host,
      port: REDIS_CONFIG.port,
      password: REDIS_CONFIG.password,
    };

    this.worker = new Worker<ImageUploadJob>(
      IMAGE_UPLOAD_QUEUE,
      async (job) =>
        runInJobContext(job.data, () => this.processImageUploadJob(job.data)),
      { connection, concurrency: 3 }, // Process 3 images at a time
    );

    this.worker.on('completed', (job) => {
      runInJobContext(job.data, () =>
        this.logger.log(
          `Image upload job ${job.id} completed for ${job.data.resourceType}:${job.data.resourceId}`,
        ),
      );
    });

    // The operator hears of a job that failed its last attempt (observability.md O6)
    this.worker.on('failed', (job, error) =>
      alertOnFinalFailure('image-service', IMAGE_UPLOAD_QUEUE, job, error),
    );
    this.worker.on('failed', (job, err) => {
      runInJobContext(job?.data, () =>
        this.logger.error(
          `Image upload job ${job?.id} failed: ${getErrorMessage(err)}`,
          getErrorStack(err),
        ),
      );
    });

    this.logger.log('ImageQueueService worker initialized');
  }

  async onModuleDestroy() {
    await this.worker?.close();
    await this.queue?.close();
    await this.entityClient?.close();
    await this.nodeClient?.close();
    this.logger.log('ImageQueueService closed');
  }

  /**
   * Queue an image upload job for async processing
   */
  async queueImageUpload(job: ImageUploadJob): Promise<void> {
    await this.queue.add(
      `${job.resourceType}.image-upload`,
      withCorrelationId(job),
      {
        ...DEFAULT_JOB_OPTIONS,
        attempts: IMAGE_COPY_ATTEMPTS, // Fewer retries for image uploads
        backoff: {
          type: 'exponential',
          delay: 2000, // Start with 2 seconds
        },
        // A failed copy is listed to the tenant (copyFailures) until dismissed or
        // a month old
        removeOnFail: { age: FAILED_COPY_KEPT_SECONDS },
      },
    );
    this.logger.debug(
      `Queued image upload for ${job.resourceType}:${job.resourceId}`,
    );
  }

  /**
   * The tenant's copies that failed for good (every attempt), newest first: the
   * record kept its image. Reads the queue's failed jobs, which expire after a month.
   */
  async copyFailures(
    tenantId: string,
    resourceType?: ImageCopyFailureQuery['resourceType'],
  ): Promise<ImageCopyFailure[]> {
    const failed = (await this.queue.getFailed(
      0,
      FAILED_COPIES_READ - 1,
    )) as Job<ImageUploadJob>[];
    return failed
      .filter(
        (job) =>
          job.data.tenantId === tenantId &&
          (!resourceType || job.data.resourceType === resourceType) &&
          job.attemptsMade >= (job.opts.attempts ?? 1),
      )
      .sort((a, b) => (b.finishedOn ?? 0) - (a.finishedOn ?? 0))
      .slice(0, COPY_FAILURES_LISTED)
      .map((job) => ({
        id: String(job.id),
        resourceType: job.data.resourceType,
        resourceId: job.data.resourceId,
        recordName: job.data.recordName ?? null,
        sourceUrl: job.data.sourceUrl,
        reason: job.failedReason || 'Unknown error',
        failedAt: new Date(job.finishedOn ?? job.timestamp).toISOString(),
      }));
  }

  /** Removes one of the tenant's failed copies from the list */
  async dismissCopyFailure(
    tenantId: string,
    id: string,
  ): Promise<{ success: true }> {
    const job = (await this.queue.getJob(id)) as
      Job<ImageUploadJob> | undefined;
    if (!job || job.data.tenantId !== tenantId) {
      throw new NotFoundException('Failed image copy not found');
    }
    await job.remove();
    return { success: true };
  }

  /**
   * Process an image upload job
   */
  private async processImageUploadJob(job: ImageUploadJob): Promise<void> {
    const {
      tenantId,
      resourceType,
      resourceId,
      sourceUrl,
      expectedImage,
      folder,
      publicId,
    } = job;

    try {
      // Upload the image to Cloudinary
      const result = await this.imageService.uploadFromUrl(
        tenantId,
        sourceUrl,
        folder,
        publicId,
      );

      // Update the resource with the new image URL
      await this.updateResourceImage(
        tenantId,
        resourceType,
        resourceId,
        result.url,
        expectedImage,
      );

      this.logger.log(
        `Successfully uploaded image for ${resourceType}:${resourceId}`,
      );
    } catch (error) {
      this.logger.error(
        `Failed to upload image for ${resourceType}:${resourceId}: ${getErrorMessage(error)}`,
      );
      throw error; // Re-throw to trigger retry
    }
  }

  /**
   * Update the resource with the uploaded image URL
   */
  private async updateResourceImage(
    tenantId: string,
    resourceType: 'entity' | 'node',
    resourceId: string,
    imageUrl: string,
    expectedImage: string | null,
  ): Promise<void> {
    const client =
      resourceType === 'entity' ? this.entityClient : this.nodeClient;
    const pattern =
      resourceType === 'entity'
        ? MESSAGE_PATTERNS.ENTITY_UPDATE_IMAGE
        : MESSAGE_PATTERNS.NODE_UPDATE_IMAGE;

    await firstValueFrom(
      message$(client, pattern, {
        tenantId,
        id: resourceId,
        image: imageUrl,
        expectedImage,
      }).pipe(
        timeout(10000),
        catchError((err) => {
          this.logger.error(
            `Failed to update ${resourceType} image: ${getErrorMessage(err)}`,
          );
          return of(null);
        }),
      ),
    );
  }
}
