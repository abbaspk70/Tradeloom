import { Module } from '@nestjs/common';
import { MappingSetController } from './mapping-set.controller';
import { FieldMappingController } from './field-mapping.controller';
import { SyncTargetConfigController } from './sync-target-config.controller';
import { MappingSetService } from './mapping-set.service';
import { FieldMappingService } from './field-mapping.service';
import { SyncTargetConfigService } from './sync-target-config.service';

/**
 * Mapping sets, field mappings and sync target configs (CRUD).
 */
@Module({
  controllers: [
    MappingSetController,
    FieldMappingController,
    SyncTargetConfigController,
  ],
  providers: [MappingSetService, FieldMappingService, SyncTargetConfigService],
})
export class MappingsModule {}
