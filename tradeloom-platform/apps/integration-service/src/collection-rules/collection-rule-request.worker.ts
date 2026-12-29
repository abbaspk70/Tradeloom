import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Worker } from 'bullmq';
import {
  COLLECTION_RULE_QUEUE,
  getErrorMessage,
  REDIS_CONFIG,
  runInJobContext,
  alertOnFinalFailure,
} from '@app/shared';
import type { CollectionRuleRequest } from '@app/shared';
import { CollectionRuleRequestService } from './collection-rule-request.service';

/** Consumes COLLECTION_RULE_QUEUE: collection rules of approved content drafts. */
@Injectable()
export class CollectionRuleRequestWorker
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(CollectionRuleRequestWorker.name);
  private worker: Worker<CollectionRuleRequest>;

  constructor(private readonly requests: CollectionRuleRequestService) {}

  onModuleInit() {
    this.worker = new Worker<CollectionRuleRequest>(
      COLLECTION_RULE_QUEUE,
      async (job) =>
        runInJobContext(job.data, () => this.requests.apply(job.data)),
      {
        connection: {
          host: REDIS_CONFIG.host,
          port: REDIS_CONFIG.port,
          password: REDIS_CONFIG.password,
        },
        concurrency: 1,
      },
    );
    // The operator hears of a job that failed its last attempt (observability.md O6)
    this.worker.on('failed', (job, error) =>
      alertOnFinalFailure(
        'integration-service',
        COLLECTION_RULE_QUEUE,
        job,
        error,
      ),
    );
    this.worker.on('failed', (job, error) => {
      const attempts = job?.opts.attempts ?? 1;
      const final = (job?.attemptsMade ?? 0) >= attempts;
      runInJobContext(job?.data, () => {
        const detail = `Collection rule for page ${job?.data.nodeId} (draft ${job?.data.draftId}): ${getErrorMessage(error)}`;
        if (final) this.logger.error(`${detail}; giving up`);
        else this.logger.debug(`${detail}; retrying`);
      });
    });
    this.worker.on('error', (error) =>
      this.logger.error(
        `Collection rule worker error: ${getErrorMessage(error)}`,
      ),
    );
  }

  async onModuleDestroy() {
    await this.worker?.close();
  }
}
