import { Module } from '@nestjs/common';
import { IntegrationLogController } from './integration-log.controller';
import { IntegrationLogService } from './integration-log.service';

/**
 * Integration logs.
 */
@Module({
  controllers: [IntegrationLogController],
  providers: [IntegrationLogService],
  exports: [IntegrationLogService],
})
export class LogsModule {}
