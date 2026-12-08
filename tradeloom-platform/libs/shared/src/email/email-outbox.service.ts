import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';
import { randomUUID } from 'crypto';
import { REDIS_CONFIG } from '../events/events.constants';
import { withCorrelationId } from '../correlation/correlation-context';
import { EMAIL_JOB_OPTIONS, EMAIL_QUEUE } from './email.constants';
import type { EmailJob } from './email.types';

/**
 * Queues an email for notification-service, the one sender (docs/design/emails.md).
 * Call it after the change the email reports has committed; it decides nothing about
 * delivery, and a failing provider never fails the caller's change.
 */
@Injectable()
export class EmailOutbox implements OnModuleDestroy {
  private readonly logger = new Logger(EmailOutbox.name);
  private readonly emailQueue = new Queue<EmailJob>(EMAIL_QUEUE, {
    connection: {
      host: REDIS_CONFIG.host,
      port: REDIS_CONFIG.port,
      password: REDIS_CONFIG.password,
    },
  });

  async queue(job: EmailJob): Promise<void> {
    await this.emailQueue.add(job.kind, withCorrelationId(job), {
      ...EMAIL_JOB_OPTIONS,
      // Its own id: the email log keys on it, and "Send again" finds the job by it
      jobId: randomUUID(),
    });
    this.logger.log({
      event: 'email_queued',
      tenantId: job.tenantId,
      kind: job.kind,
      ...job.ref,
    });
  }

  async onModuleDestroy() {
    await this.emailQueue.close();
  }
}
