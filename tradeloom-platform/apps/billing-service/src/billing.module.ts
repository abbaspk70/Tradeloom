import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { EmailOutboxModule, HealthController, PrismaModule } from '@app/shared';
import { BillingController } from './billing.controller';
import { BillingClockWorker } from './subscriptions/billing-clock.worker';
import { BillingEmailsService } from './subscriptions/billing-emails.service';
import { BillingEventsWorker } from './subscriptions/billing-events.worker';
import { BillingSettingsService } from './plans/billing-settings.service';
import { OwnerBillingService } from './owner/owner-billing.service';
import { OwnerShopsService } from './owner/owner-shops.service';
import { PaymentService } from './payments/payment.service';
import { MessagePackService } from './packs/message-pack.service';
import { PlanService } from './plans/plan.service';
import { PriceMoveService } from './price-moves/price-move.service';
import { SubscriptionService } from './subscriptions/subscription.service';
import { ShopBillingService } from './shop-billing/shop-billing.service';
import { StripeAccount } from './stripe/stripe-account';
import { StripeCatalogService } from './stripe/stripe-catalog.service';
import { StripeWebhookService } from './stripe/stripe-webhook.service';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '.env.local'],
    }),
    PrismaModule,
    EmailOutboxModule,
  ],
  controllers: [HealthController, BillingController],
  providers: [
    PlanService,
    BillingSettingsService,
    SubscriptionService,
    OwnerShopsService,
    OwnerBillingService,
    PaymentService,
    PriceMoveService,
    BillingEventsWorker,
    BillingEmailsService,
    BillingClockWorker,
    MessagePackService,
    StripeAccount,
    StripeCatalogService,
    ShopBillingService,
    StripeWebhookService,
  ],
})
export class BillingModule {}
