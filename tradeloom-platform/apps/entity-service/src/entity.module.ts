import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ClientsModule, Transport } from '@nestjs/microservices';
import {
  PrismaModule,
  SERVICES,
  EventBusModule,
  HealthController,
} from '@app/shared';
import { EntityController } from './entity.controller';
import { EntityService } from './entity.service';
import { EntityImportService } from './entity-import.service';
import { UnusedImagesService } from './unused-images.service';
import { EntityEvents } from './entity-events';
import { EntityTypeController } from './entity-type.controller';
import { EntityTypeService } from './entity-type.service';
import { EntityAttributeController } from './entity-attribute.controller';
import { EntityAttributeService } from './entity-attribute.service';
import { EntityAttributeImportService } from './entity-attribute-import.service';
import { EntityAttributeValueController } from './entity-attribute-value.controller';
import { EntityAttributeValueService } from './entity-attribute-value.service';
import { EntityVariantController } from './entity-variant.controller';
import { EntityVariantService } from './entity-variant.service';
import { TradeInModule } from './trade-in/trade-in.module';
import { EntityDraftController } from './entity-drafts/entity-draft.controller';
import { EntityDraftService } from './entity-drafts/entity-draft.service';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    PrismaModule,
    EventBusModule,
    TradeInModule,
    ClientsModule.registerAsync([
      {
        name: SERVICES.IMAGE,
        imports: [ConfigModule],
        useFactory: (configService: ConfigService) => ({
          transport: Transport.TCP,
          options: {
            host:
              configService.get<string>('IMAGE_SERVICE_HOST') || 'localhost',
            port: parseInt(
              configService.get<string>('IMAGE_SERVICE_PORT') || '4005',
              10,
            ),
          },
        }),
        inject: [ConfigService],
      },
    ]),
  ],
  controllers: [
    HealthController,
    EntityController,
    EntityTypeController,
    EntityAttributeController,
    EntityAttributeValueController,
    EntityVariantController,
    EntityDraftController,
  ],
  providers: [
    EntityImportService,
    UnusedImagesService,
    EntityService,
    EntityEvents,
    EntityTypeService,
    EntityAttributeService,
    EntityAttributeImportService,
    EntityAttributeValueService,
    EntityVariantService,
    EntityDraftService,
  ],
})
export class EntityModule {}
