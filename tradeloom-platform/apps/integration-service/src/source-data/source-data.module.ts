import { Module } from '@nestjs/common';
import { SourceDataService } from './source-data.service';

/**
 * Loads the data an entity, node or service syncs with (bulk sync, Stage 2,
 * relationship retries, manual sync).
 */
@Module({
  providers: [SourceDataService],
  exports: [SourceDataService],
})
export class SourceDataModule {}
