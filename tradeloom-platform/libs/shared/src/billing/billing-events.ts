import { Injectable, Logger, Module, OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';
import { DEFAULT_JOB_OPTIONS, REDIS_CONFIG } from '../events/events.constants';
import { withCorrelationId } from '../correlation/correlation-context';

// What auth-service tells billing-service (docs/design/billing.md § 4): a shop signed up
// with a plan (its Subscription is made, pending), a shop was approved (it gets its plan).
// Queued after the change commits; billing-service's worker takes them in order.
export const BILLING_EVENTS_QUEUE = 'billing-events';

export type BillingEvent =
  | { kind: 'tenant_signed_up'; tenantId: string; plan: string }
  | { kind: 'tenant_approved'; tenantId: string }
  // A demo shop was made (free on the Demo plan) / handed over with the plan it gets
  // when its owner accepts (go-to-market.md M3)
  | { kind: 'demo_created'; tenantId: string }
  | { kind: 'demo_plan_chosen'; tenantId: string; plan: string };

@Injectable()
export class BillingEvents implements OnModuleDestroy {
  private readonly logger = new Logger(BillingEvents.name);
  private readonly queue = new Queue<BillingEvent>(BILLING_EVENTS_QUEUE, {
    connection: {
      host: REDIS_CONFIG.host,
      port: REDIS_CONFIG.port,
      password: REDIS_CONFIG.password,
    },
  });

  async publish(event: BillingEvent): Promise<void> {
    await this.queue.add(
      event.kind,
      withCorrelationId(event),
      DEFAULT_JOB_OPTIONS,
    );
    this.logger.log({ event: 'billing_event_queued', ...event });
  }

  async onModuleDestroy() {
    await this.queue.close();
  }
}

/** Imported by the services that tell billing-service about a shop (auth-service) */
@Module({ providers: [BillingEvents], exports: [BillingEvents] })
export class BillingEventsModule {}
