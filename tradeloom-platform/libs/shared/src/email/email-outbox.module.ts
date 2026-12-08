import { Module } from '@nestjs/common';
import { EmailOutbox } from './email-outbox.service';

/** Imported by the services that queue emails (they never send them themselves) */
@Module({
  providers: [EmailOutbox],
  exports: [EmailOutbox],
})
export class EmailOutboxModule {}
