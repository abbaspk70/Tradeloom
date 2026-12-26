import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { HealthController, PrismaModule } from '@app/shared';
import { BillingController } from './billing.controller';
import { BillingEventsWorker } from './subscriptions/billing-events.worker';
import { BillingSettingsService } from './plans/billing-settings.service';
import { OwnerShopsService } from './owner/owner-shops.service';
import { PlanService } from './plans/plan.service';
import { SubscriptionService } from './subscriptions/subscription.service';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '.env.local'],
    }),
    PrismaModule,
  ],
  controllers: [HealthController, BillingController],
  providers: [
    PlanService,
    BillingSettingsService,
    SubscriptionService,
    OwnerShopsService,
    BillingEventsWorker,
  ],
})
export class BillingModule {}
