import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule, EventBusModule, HealthController } from '@app/shared';
import { TenantController } from './tenant.controller';
import { TenantService } from './tenant.service';
import { BusinessProfileController } from './business-profile.controller';
import { ContentGuidelinesService } from './content-guidelines.service';
import { BusinessProfileService } from './business-profile.service';
import { ShopLocationController } from './shop-location.controller';
import { ShopLocationService } from './shop-location.service';
import { OperatorProfileController } from './operator/operator-profile.controller';
import { OperatorProfileService } from './operator/operator-profile.service';
import { ShopRetentionController } from './retention/shop-retention.controller';
import { ShopRetentionService } from './retention/shop-retention.service';
import { ShopRetentionWorker } from './retention/shop-retention.worker';
import { DemoShopsController } from './demos/demo-shops.controller';
import { DemoShopsService } from './demos/demo-shops.service';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '.env.local'],
    }),
    PrismaModule,
    EventBusModule,
  ],
  controllers: [
    HealthController,
    TenantController,
    BusinessProfileController,
    ShopLocationController,
    ShopRetentionController,
    OperatorProfileController,
    DemoShopsController,
  ],
  providers: [
    TenantService,
    BusinessProfileService,
    ContentGuidelinesService,
    ShopLocationService,
    ShopRetentionService,
    OperatorProfileService,
    ShopRetentionWorker,
    DemoShopsService,
  ],
})
export class TenantModule {}
