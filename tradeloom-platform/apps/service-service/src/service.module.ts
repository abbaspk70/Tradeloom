import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule, EventBusModule, HealthController } from '@app/shared';
import { ServiceTemplateController } from './service-template.controller';
import { ServiceTemplateService } from './service-template.service';
import { ServiceController } from './service.controller';
import { ServiceService } from './service.service';
import { ServiceEvents } from './service-events';
import { ServiceImportService } from './service-import.service';
import { ServiceGenerationService } from './service-generation.service';
import { CustomFieldController } from './custom-field.controller';
import { CustomFieldService } from './custom-field.service';
import { ServiceOptionWriter } from './service-options';
import { ServiceIntegrity } from './service-integrity';
import { ServiceCoverageService } from './service-coverage.service';
import { ServiceDraftController } from './service-drafts/service-draft.controller';
import { ServiceDraftService } from './service-drafts/service-draft.service';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    PrismaModule,
    EventBusModule,
  ],
  controllers: [
    HealthController,
    ServiceTemplateController,
    ServiceController,
    CustomFieldController,
    ServiceDraftController,
  ],
  providers: [
    ServiceTemplateService,
    ServiceService,
    ServiceImportService,
    ServiceGenerationService,
    ServiceEvents,
    CustomFieldService,
    ServiceOptionWriter,
    ServiceIntegrity,
    ServiceCoverageService,
    ServiceDraftService,
  ],
})
export class ServiceModule {}
