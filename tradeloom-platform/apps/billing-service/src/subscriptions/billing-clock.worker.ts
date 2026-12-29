import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import {
  getErrorMessage,
  getErrorStack,
  PrismaService,
  REDIS_CONFIG,
  alertOnFinalFailure,
} from '@app/shared';
import { PriceMoveService } from '../price-moves/price-move.service';
import { StripeAccount } from '../stripe/stripe-account';
import { SubscriptionService } from './subscription.service';

const connection = () => ({
  host: REDIS_CONFIG.host,
  port: REDIS_CONFIG.port,
  password: REDIS_CONFIG.password,
});

// billing-service's own queue for its hourly job; nothing else queues on it
const CLOCK_QUEUE = 'billing-clock';
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
/** "Your trial ends in 3 days" */
const REMINDER_DAYS = 3;

export interface ClockResult {
  reminded: number;
  trialsEnded: number;
  graceEnded: number;
  pricesMoved: number;
  failed: number;
}

/**
 * What happens to a shop with time (docs/design/billing.md § 5), once an hour: a trial's
 * reminder 3 days before its end, the end of a trial nobody paid for, and the end of the
 * grace days after a failed payment (the Stripe subscription is cancelled, and Stripe's
 * answer ends the shop's access), and a move to a new price whose notice period is over
 * (B6d). A scheduler in Redis runs it once however many
 * instances start. Nothing happens while payments are off: a trial must never end
 * without a way to pay. A shop that fails is logged and tried again the next hour.
 */
@Injectable()
export class BillingClockWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BillingClockWorker.name);
  private readonly queue = new Queue(CLOCK_QUEUE, { connection: connection() });
  private worker?: Worker;

  constructor(
    private readonly prisma: PrismaService,
    private readonly account: StripeAccount,
    private readonly subscriptions: SubscriptionService,
    private readonly priceMoves: PriceMoveService,
  ) {}

  async onModuleInit() {
    this.worker = new Worker(CLOCK_QUEUE, () => this.tick(), {
      connection: connection(),
    });
    // The operator hears of a job that failed its last attempt (observability.md O6)
    this.worker.on('failed', (job, error) =>
      alertOnFinalFailure('billing-service', CLOCK_QUEUE, job, error),
    );
    await this.queue.upsertJobScheduler(
      'hourly',
      { every: HOUR_MS },
      {
        name: 'billing.clock',
        opts: { removeOnComplete: true, removeOnFail: 50 },
      },
    );
  }

  async onModuleDestroy() {
    await this.worker?.close();
    await this.queue.close();
  }

  async tick(now: Date = new Date()): Promise<ClockResult> {
    const result: ClockResult = {
      reminded: 0,
      trialsEnded: 0,
      graceEnded: 0,
      pricesMoved: 0,
      failed: 0,
    };
    if (this.account.mode === 'off') {
      this.logger.debug({
        event: 'billing_clock_skipped',
        reason: 'payments_off',
      });
      return result;
    }
    const unpaidTrial = {
      state: 'trialing' as const,
      stripeSubscriptionId: null,
    };
    const [reminders, endedTrials, settings] = await Promise.all([
      this.prisma.subscription.findMany({
        where: {
          ...unpaidTrial,
          trialReminderSentAt: null,
          trialEndsAt: {
            gt: now,
            lte: new Date(now.getTime() + REMINDER_DAYS * DAY_MS),
          },
        },
        select: { tenantId: true },
      }),
      this.prisma.subscription.findMany({
        where: { ...unpaidTrial, trialEndsAt: { lte: now } },
        select: { tenantId: true },
      }),
      this.prisma.billingSettings.findUniqueOrThrow({
        where: { id: 1 },
        select: { graceDays: true },
      }),
    ]);
    const graceOver = await this.prisma.subscription.findMany({
      where: {
        state: 'past_due',
        stripeSubscriptionId: { not: null },
        pastDueSince: {
          lte: new Date(now.getTime() - settings.graceDays * DAY_MS),
        },
      },
      select: { tenantId: true, stripeSubscriptionId: true },
    });

    for (const { tenantId } of reminders) {
      if (
        await this.each(result, 'trial_reminder', tenantId, () =>
          this.subscriptions.remindTrialEnding(tenantId, now),
        )
      ) {
        result.reminded++;
      }
    }
    for (const { tenantId } of endedTrials) {
      if (
        await this.each(result, 'trial_end', tenantId, () =>
          this.subscriptions.endTrial(tenantId, now),
        )
      ) {
        result.trialsEnded++;
      }
    }
    for (const { tenantId, stripeSubscriptionId } of graceOver) {
      if (!stripeSubscriptionId) continue;
      if (
        await this.each(result, 'grace_end', tenantId, () =>
          this.endGrace(stripeSubscriptionId),
        )
      ) {
        result.graceEnded++;
      }
    }
    for (const tenantId of await this.priceMoves.due(now)) {
      if (
        await this.each(result, 'price_move', tenantId, () =>
          this.priceMoves.move(tenantId),
        )
      ) {
        result.pricesMoved++;
      }
    }
    this.logger.log({ event: 'billing_clock_done', ...result });
    return result;
  }

  /**
   * The grace days are over: cancel the Stripe subscription now and apply Stripe's answer
   * (ended, features off, the admins told). One cancelled already (Stripe's own dunning,
   * or a webhook not yet arrived) is applied as it is.
   */
  private async endGrace(stripeSubscriptionId: string): Promise<boolean> {
    const current =
      await this.account.api.subscriptions.retrieve(stripeSubscriptionId);
    const ended =
      current.status === 'canceled'
        ? current
        : await this.account.api.subscriptions.cancel(stripeSubscriptionId, {
            invoice_now: false,
            prorate: false,
          });
    await this.subscriptions.syncFromStripe(ended);
    return true;
  }

  /** One shop's step; a failure is logged and counted, and the others go on */
  private async each(
    result: ClockResult,
    step: string,
    tenantId: string,
    run: () => Promise<boolean>,
  ): Promise<boolean> {
    try {
      return await run();
    } catch (error) {
      result.failed++;
      this.logger.error(
        {
          event: 'billing_clock_failed',
          step,
          tenantId,
          error: getErrorMessage(error),
        },
        getErrorStack(error),
      );
      return false;
    }
  }
}
