import {
  Injectable,
  Logger,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';
import {
  ClientProxy,
  ClientProxyFactory,
  Transport,
} from '@nestjs/microservices';
import { ConfigService } from '@nestjs/config';
import { Worker, Queue } from 'bullmq';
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
} from '@app/shared';
import type { ImageUploadJob } from '@app/shared';
import { ImageService } from './image.service';
import { firstValueFrom, timeout, catchError } from 'rxjs';
import { of } from 'rxjs';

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
        attempts: 3, // Fewer retries for image uploads
        backoff: {
          type: 'exponential',
          delay: 2000, // Start with 2 seconds
        },
      },
    );
    this.logger.debug(
      `Queued image upload for ${job.resourceType}:${job.resourceId}`,
    );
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
