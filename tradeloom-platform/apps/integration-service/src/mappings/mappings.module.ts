import { Module } from '@nestjs/common';
import { ProvidersModule } from '../providers/providers.module';
import { MappingSetController } from './mapping-set.controller';
import { FieldMappingController } from './field-mapping.controller';
import { SyncTargetConfigController } from './sync-target-config.controller';
import { MappingSetService } from './mapping-set.service';
import { FieldMappingService } from './field-mapping.service';
import { SyncTargetConfigService } from './sync-target-config.service';
import { MappingService } from './mapping.service';

/**
 * Mapping sets, field mappings, sync target configs and the MappingService the sync engine uses.
 */
@Module({
  imports: [ProvidersModule],
  controllers: [
    MappingSetController,
    FieldMappingController,
    SyncTargetConfigController,
  ],
  providers: [
    MappingSetService,
    FieldMappingService,
    SyncTargetConfigService,
    MappingService,
  ],
  exports: [MappingService],
})
export class MappingsModule {}
