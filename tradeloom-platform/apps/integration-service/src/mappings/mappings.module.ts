import { Module } from '@nestjs/common';
import { MappingSetController } from './mapping-set.controller';
import { FieldMappingController } from './field-mapping.controller';
import { SyncTargetConfigController } from './sync-target-config.controller';
import { MappingSetService } from './mapping-set.service';
import { FieldMappingService } from './field-mapping.service';
import { SyncTargetConfigService } from './sync-target-config.service';
import { MappingPreviewService } from './mapping-preview.service';
import { ProvidersModule } from '../providers/providers.module';
import { SourceDataModule } from '../source-data/source-data.module';

/**
 * Mapping sets, field mappings and sync target configs (CRUD), and the mapping
 * preview (the form's rows applied to one record, nothing written).
 */
@Module({
  imports: [ProvidersModule, SourceDataModule],
  controllers: [
    MappingSetController,
    FieldMappingController,
    SyncTargetConfigController,
  ],
  providers: [
    MappingSetService,
    FieldMappingService,
    SyncTargetConfigService,
    MappingPreviewService,
  ],
})
export class MappingsModule {}
