import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule, EventBusModule, HealthController } from '@app/shared';
import { ServiceTemplateController } from './service-template.controller';
import { ServiceTemplateService } from './service-template.service';
import { ServiceController } from './service.controller';
import { ServiceService } from './service.service';
import { ServiceEvents } from './service-events';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    PrismaModule,
    EventBusModule,
  ],
  controllers: [HealthController, ServiceTemplateController, ServiceController],
  providers: [ServiceTemplateService, ServiceService, ServiceEvents],
})
export class ServiceModule {}
