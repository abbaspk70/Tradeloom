import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ClientsModule, Transport } from '@nestjs/microservices';
import {
  PrismaModule,
  SERVICES,
  EventBusModule,
  HealthController,
} from '@app/shared';
import { NodeController } from './node.controller';
import { NodeService } from './node.service';
import { NodeImportService } from './node-import.service';
import { NodeEvents } from './node-events';
import { NodeGroupController } from './node-group.controller';
import { NodeGroupService } from './node-group.service';
import { NodeTypeController } from './node-type.controller';
import { NodeTypeService } from './node-type.service';
import { ContentDraftController } from './content-drafts/content-draft.controller';
import { ContentDraftService } from './content-drafts/content-draft.service';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    PrismaModule,
    EventBusModule,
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
    NodeController,
    NodeGroupController,
    NodeTypeController,
    ContentDraftController,
  ],
  providers: [
    NodeImportService,
    NodeService,
    NodeEvents,
    NodeGroupService,
    NodeTypeService,
    ContentDraftService,
  ],
})
export class NodeModule {}
