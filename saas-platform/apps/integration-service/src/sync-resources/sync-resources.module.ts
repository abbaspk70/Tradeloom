import { Module } from '@nestjs/common';
import { SyncResourceController } from './sync-resource.controller';
import { SyncResourceService } from './sync-resource.service';

/**
 * SyncResource CRUD; SyncResourceService is the GID lookup used across the pipeline.
 */
@Module({
  controllers: [SyncResourceController],
  providers: [SyncResourceService],
  exports: [SyncResourceService],
})
export class SyncResourcesModule {}
