import { Module } from '@nestjs/common';
import { ProvidersModule } from '../providers/providers.module';
import { ExternalConnectionController } from './external-connection.controller';
import { ExternalConnectionService } from './external-connection.service';

/**
 * External connection (provider credentials) CRUD.
 */
@Module({
  imports: [ProvidersModule],
  controllers: [ExternalConnectionController],
  providers: [ExternalConnectionService],
})
export class ConnectionsModule {}
