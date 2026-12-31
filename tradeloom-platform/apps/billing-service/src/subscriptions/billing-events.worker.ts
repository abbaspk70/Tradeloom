import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Worker, type Job } from 'bullmq';
import {
  BILLING_EVENTS_QUEUE,
  REDIS_CONFIG,
  runInJobContext,
  alertOnFinalFailure,
} from '@app/shared';
import type { BillingEvent } from '@app/shared';
import { SubscriptionService } from './subscription.service';

/**
 * auth-service's billing events (docs/design/billing.md § 4; demos: go-to-market.md M3), one
 * at a time so a shop's signup is handled before its approval. A failed job is retried (DEFAULT_JOB_OPTIONS).
 */
@Injectable()
export class BillingEventsWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BillingEventsWorker.name);
  private worker?: Worker<BillingEvent>;

  constructor(private readonly subscriptions: SubscriptionService) {}

  onModuleInit() {
    this.worker = new Worker<BillingEvent>(
      BILLING_EVENTS_QUEUE,
      (job) => runInJobContext(job.data, () => this.process(job)),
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
      alertOnFinalFailure('billing-service', BILLING_EVENTS_QUEUE, job, error),
    );
  }

  async onModuleDestroy() {
    await this.worker?.close();
  }

  async process(job: Job<BillingEvent>): Promise<void> {
    const event = job.data;
    switch (event.kind) {
      case 'tenant_signed_up':
        return this.subscriptions.signedUp(event.tenantId, event.plan);
      case 'tenant_approved':
        return this.subscriptions.approved(event.tenantId);
      case 'demo_created':
        return this.subscriptions.demoCreated(event.tenantId);
      case 'demo_plan_chosen':
        return this.subscriptions.demoPlanChosen(event.tenantId, event.plan);
      default:
        this.logger.warn({ event: 'billing_event_unknown', name: job.name });
    }
  }
}
