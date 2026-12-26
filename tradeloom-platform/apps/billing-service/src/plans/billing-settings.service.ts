import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '@app/shared';
import type { BillingSettings, SaveBillingSettingsDto } from '@app/shared';
import type { Prisma } from '@prisma/client';
import { StripeAccount } from '../stripe/stripe-account';

// The one row of billing settings (docs/design/billing.md § 2): trial, grace and the
// extra-messages pack. Seeded by the migration; used by trials and packs (B4, B5).
const SETTINGS_ID = 1;

const settingsSelect = {
  trialDays: true,
  trialMessages: true,
  graceDays: true,
  packMessages: true,
  packPriceSek: true,
  packPriceEur: true,
} satisfies Prisma.BillingSettingsSelect;

@Injectable()
export class BillingSettingsService {
  private readonly logger = new Logger(BillingSettingsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly account: StripeAccount,
  ) {}

  /** The settings, and whether shops can pay yet (Stripe's keys on this server) */
  async get(): Promise<BillingSettings> {
    const settings = await this.prisma.billingSettings.findUniqueOrThrow({
      where: { id: SETTINGS_ID },
      select: settingsSelect,
    });
    return { ...settings, payments: this.account.mode };
  }

  /** Saves them; the trial's messages reach every shop in a trial without its own deal's */
  async save(dto: SaveBillingSettingsDto): Promise<BillingSettings> {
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
