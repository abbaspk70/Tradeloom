import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Worker } from 'bullmq';
import {
  getErrorMessage,
  LOOKUP_QUEUE,
  REDIS_CONFIG,
  runInJobContext,
} from '@app/shared';
import type { LookupChangedEvent } from '@app/shared';
import { DependentSyncService } from './dependent-sync.service';

/**
 * Consumes LOOKUP_QUEUE: a template, variant, node group or type, or entity type
 * changed columns synced records copy, and those records are re-synced.
 */
@Injectable()
export class LookupChangeWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(LookupChangeWorker.name);
  private worker: Worker<LookupChangedEvent>;

  constructor(private readonly dependentSync: DependentSyncService) {}

  onModuleInit() {
    this.worker = new Worker<LookupChangedEvent>(
      LOOKUP_QUEUE,
      async (job) =>
        runInJobContext(job.data, () =>
          this.dependentSync.scheduleLookupDependents(job.data),
        ),
      {
        connection: {
          host: REDIS_CONFIG.host,
          port: REDIS_CONFIG.port,
          password: REDIS_CONFIG.password,
        },
        concurrency: 1,
      },
    );
    this.worker.on('failed', (job, error) => {
      runInJobContext(job?.data, () =>
        this.logger.error(
          `Lookup change ${job?.data.lookupType} ${job?.data.lookupId} failed: ${getErrorMessage(error)}`,
        ),
      );
    });
    this.worker.on('error', (error) =>
      this.logger.error(`Lookup worker error: ${getErrorMessage(error)}`),
    );
  }

  async onModuleDestroy() {
    await this.worker?.close();
  }
}
