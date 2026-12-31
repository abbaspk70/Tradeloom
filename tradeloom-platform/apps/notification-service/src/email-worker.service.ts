import {
  ConflictException,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue, UnrecoverableError, Worker, type Job } from 'bullmq';
import {
  EMAIL_QUEUE,
  FAILED_EMAIL_KEPT_SECONDS,
  EMAIL_RECIPIENT,
  REDIS_CONFIG,
  getErrorMessage,
  isTradeloomEmail,
  runInJobContext,
  apiError,
  alertOnFinalFailure,
  withoutAddresses,
} from '@app/shared';
import type { EmailJob } from '@app/shared';
import { EmailLogService } from './email-log.service';
import { EmailTemplateService } from './email-template.service';
import { ShopService, type Shop } from './shop.service';
import { SmtpSender } from './smtp-sender.service';
import { renderEmail } from './templates/render-email';
import type { EmailText } from './templates/text-format';
import {
  TRADELOOM_LANGUAGES,
  languageOfLocale,
  tradeloomSender,
} from './templates/tradeloom';

const connection = () => ({
  host: REDIS_CONFIG.host,
  port: REDIS_CONFIG.port,
  password: REDIS_CONFIG.password,
});

/**
 * Takes the email queue's jobs and sends them: logs the attempt, renders the kind's
 * text (the shop's own or the default) for the tenant's shop, sends through SMTP.
 * Producers decide when and to whom; a failed attempt is retried by the queue, and
 * logged as failed after the last.
 */
@Injectable()
export class EmailWorkerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EmailWorkerService.name);
  private readonly queue = new Queue<EmailJob>(EMAIL_QUEUE, {
    connection: connection(),
  });
  private worker?: Worker<EmailJob>;
  private readonly appUrl: string;

  constructor(
    private readonly log: EmailLogService,
    private readonly shops: ShopService,
    private readonly templates: EmailTemplateService,
    private readonly sender: SmtpSender,
    config: ConfigService,
  ) {
    // Tradeloom's own address, for the links in the shop's emails
    this.appUrl = config.getOrThrow<string>('APP_URL').replace(/\/$/, '');
  }

  onModuleInit() {
    this.worker = new Worker<EmailJob>(
      EMAIL_QUEUE,
      (job) => runInJobContext(job.data, () => this.process(job)),
      { connection: connection(), concurrency: 2 },
    );
    // The operator hears of a job that failed its last attempt (observability.md O6)
    this.worker.on('failed', (job, error) =>
      alertOnFinalFailure('notification-service', EMAIL_QUEUE, job, error),
    );
  }

  async onModuleDestroy() {
    await this.worker?.close();
    await this.queue.close();
  }

  async process(job: Job<EmailJob>): Promise<void> {
    const email = job.data;
    const context = {
      tenantId: email.tenantId,
      kind: email.kind,
      ...email.ref,
    };
    const messageId = await this.log.start(job.id!, email);
    if (!messageId) {
      this.logger.log({
        event: 'email_skipped',
        ...context,
        onceKey: email.onceKey,
      });
      return;
    }
    try {
      const { shop, text } = await this.senderAndText(email);
      const to = EMAIL_RECIPIENT[email.kind] === 'shop' ? shop.email : email.to;
      if (!to) {
        throw new UnrecoverableError(
          EMAIL_RECIPIENT[email.kind] === 'shop'
            ? 'The business profile has no e-mail address'
            : 'The email has no recipient',
        );
      }
      const providerMessageId = await this.sender.deliver({
        ...renderEmail(email, text, shop, this.appUrl),
        fromName: shop.name,
        to,
        replyTo: shop.email ?? undefined,
      });
      await this.log.sent(messageId, providerMessageId);
      this.logger.log({ event: 'email_sent', ...context });
    } catch (error) {
      const final =
        error instanceof UnrecoverableError ||
        job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
      const message = getErrorMessage(error);
      await this.log.failed(messageId, message, final);
      this.logger.warn({
        event: final ? 'email_failed' : 'email_retrying',
        ...context,
        attempt: job.attemptsMade + 1,
        error: withoutAddresses(message),
      });
      throw error;
    }
  }

  /**
   * The shop's email in its text, or Tradeloom's own (fixed text, sent as Tradeloom) in the
   * recipient's language, else the shop's (docs/design/languages.md, step 3)
   */
  private async senderAndText(
    email: EmailJob,
  ): Promise<{ shop: Shop; text: EmailText }> {
    if (isTradeloomEmail(email.kind)) {
      const [language, contacts] = await Promise.all([
        email.language ??
          this.shops.locale(email.tenantId).then(languageOfLocale),
        this.shops.operatorContacts(),
      ]);
      return {
        shop: tradeloomSender(language, contacts),
        text: TRADELOOM_LANGUAGES[language].texts[email.kind],
      };
    }
    const [shop, text] = await Promise.all([
      this.shops.load(email.tenantId),
      this.templates.textFor(email.tenantId, email.kind),
    ]);
    return { shop, text };
  }

  /** "Send again": retries a failed email's job while the queue still keeps it */
  async retry(tenantId: string, id: string): Promise<{ success: true }> {
    const jobId = await this.log.failedJobId(tenantId, id);
    const job = await this.queue.getJob(jobId);
    if (!job || !(await job.isFailed())) {
      throw new ConflictException(
        apiError('emailTooOld', {
          days: FAILED_EMAIL_KEPT_SECONDS / (24 * 60 * 60),
        }),
      );
    }
    await this.log.requeued(tenantId, id);
    await job.retry('failed');
    return { success: true };
  }
}
