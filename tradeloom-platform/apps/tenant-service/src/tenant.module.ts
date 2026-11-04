import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule, EventBusModule, HealthController } from '@app/shared';
import { TenantController } from './tenant.controller';
import { TenantService } from './tenant.service';
import { BusinessProfileController } from './business-profile.controller';
import { BusinessProfileService } from './business-profile.service';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '.env.local'],
    }),
    PrismaModule,
    EventBusModule,
  ],
  controllers: [HealthController, TenantController, BusinessProfileController],
  providers: [TenantService, BusinessProfileService],
})
export class TenantModule {}
