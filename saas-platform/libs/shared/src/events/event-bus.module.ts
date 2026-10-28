import { Global, Module } from '@nestjs/common';
import { EventBusService } from './event-bus.service';

/**
 * EventBusModule
 *
 * Global module that provides EventBusService for publishing sync events.
 * Import this module in any service that needs to publish events.
 */
@Global()
@Module({
  providers: [EventBusService],
  exports: [EventBusService],
})
export class EventBusModule {}

