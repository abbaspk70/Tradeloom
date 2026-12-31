import { BRAND_NAME } from '@tradeloom/brand';
import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Worker } from 'bullmq';
import {
  ALERT_QUEUE,
  REDIS_CONFIG,
  getErrorMessage,
  type AlertJob,
} from '@app/shared';
import { SmtpSender } from './smtp-sender.service';
import { renderAlert } from './templates/alert';

/**
 * Sends the operator's alerts (docs/tech-debt/observability.md O2, O6) to ALERT_EMAIL,
 * the operator's own address in the server's .env. Without it alerts are off: taken
 * from the queue and dropped (development, test stacks). Not the shop email log:
 * alerts belong to no shop.
 */
@Injectable()
export class AlertWorkerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AlertWorkerService.name);
  private readonly to: string | null;
  private worker?: Worker<AlertJob>;

  constructor(
    private readonly sender: SmtpSender,
    config: ConfigService,
  ) {
    this.to = config.get<string>('ALERT_EMAIL')?.trim() || null;
  }

  onModuleInit() {
    if (!this.to)
      this.logger.warn({
        event: 'alerts_off',
        reason: 'ALERT_EMAIL is not set',
      });
    this.worker = new Worker<AlertJob>(
      ALERT_QUEUE,
      (job) => this.handle(job.data),
      {
        connection: {
          host: REDIS_CONFIG.host,
          port: REDIS_CONFIG.port,
          password: REDIS_CONFIG.password,
        },
        concurrency: 1,
      },
    );
    // A failing alert raises no alert: it is only logged
    this.worker.on('failed', (job, error) =>
      this.logger.warn({
        event: 'alert_not_sent',
        kind: job?.data.kind,
        service: job?.data.service,
        attempt: job?.attemptsMade,
        error: getErrorMessage(error),
      }),
    );
  }

  async onModuleDestroy() {
    await this.worker?.close();
  }

  async handle(alert: AlertJob): Promise<void> {
    if (!this.to) {
      this.logger.debug({
        event: 'alert_dropped',
        kind: alert.kind,
        service: alert.service,
      });
      return;
    }
    await this.sender.deliver({
      ...renderAlert(alert),
      fromName: `${BRAND_NAME} alerts`,
      to: this.to,
    });
    this.logger.log({
      event: 'alert_sent',
      kind: alert.kind,
      service: alert.service,
    });
  }
}
