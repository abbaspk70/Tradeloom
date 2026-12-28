import {
  BadRequestException,
  Injectable,
  Logger,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaService } from '@app/shared';
import type { BillingSettings, SaveBillingSettingsDto } from '@app/shared';
import type { Prisma } from '@prisma/client';
import { StripeAccount } from '../stripe/stripe-account';

// The one row of billing settings (docs/design/billing.md § 2): trial, grace, the
// extra-messages pack, and whether signups wait for the operator (signup-approval.md;
// auth-service reads it at signup and when an email is confirmed), and the notice before a
// move to a new price (B6d). Seeded by the migration; used by trials and packs (B4, B5).
const SETTINGS_ID = 1;

const settingsSelect = {
  trialDays: true,
  trialMessages: true,
  graceDays: true,
  packMessages: true,
  packPriceSek: true,
  packPriceEur: true,
  approveSignupsByHand: true,
  priceNoticeDays: true,
} satisfies Prisma.BillingSettingsSelect;

@Injectable()
export class BillingSettingsService implements OnModuleInit {
  private readonly logger = new Logger(BillingSettingsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly account: StripeAccount,
  ) {}

  /**
   * Signups open without the operator only while payments are on: otherwise an approved
   * shop is free with no end. A server started without Stripe's keys switches approval
   * by hand back on.
   */
  async onModuleInit() {
    if (this.account.mode !== 'off') return;
    const { count } = await this.prisma.billingSettings.updateMany({
      where: { id: SETTINGS_ID, approveSignupsByHand: false },
      data: { approveSignupsByHand: true },
    });
    if (count > 0) {
      this.logger.warn({ event: 'signups_by_hand_restored' });
    }
  }

  /** The settings, and whether shops can pay yet (Stripe's keys on this server) */
  async get(): Promise<BillingSettings> {
    const settings = await this.prisma.billingSettings.findUniqueOrThrow({
      where: { id: SETTINGS_ID },
      select: settingsSelect,
    });
    return { ...settings, payments: this.account.mode };
  }

  /** Days between the email about a new price and the move to it */
  async priceNoticeDays(): Promise<number> {
    const { priceNoticeDays } =
      await this.prisma.billingSettings.findUniqueOrThrow({
        where: { id: SETTINGS_ID },
        select: { priceNoticeDays: true },
      });
    return priceNoticeDays;
  }

  /** Saves them; the trial's messages reach every shop in a trial without its own deal's */
  async save(dto: SaveBillingSettingsDto): Promise<BillingSettings> {
    if (!dto.approveSignupsByHand && this.account.mode === 'off') {
      throw new BadRequestException(
        'Signups can open without your approval only while payments are on: a trial must end with a way to pay',
      );
    }
    const trials = await this.prisma.$transaction(async (tx) => {
      await tx.billingSettings.update({
        where: { id: SETTINGS_ID },
        data: dto,
      });
      const { count } = await tx.tenant.updateMany({
        where: { subscription: { state: 'trialing', dealMessages: null } },
        data: { chatMessages: dto.trialMessages },
      });
      return count;
    });
    this.logger.log({ event: 'billing_settings_saved', trials });
    return this.get();
  }
}
