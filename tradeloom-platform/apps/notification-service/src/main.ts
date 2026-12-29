import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { NotificationModule } from './notification.module';
import {
  CorrelationInterceptor,
  CorrelationLogger,
  RpcExceptionsFilter,
} from '@app/shared';

async function bootstrap() {
  const app = await NestFactory.createMicroservice<MicroserviceOptions>(
    NotificationModule,
    {
      logger: new CorrelationLogger(),
      transport: Transport.TCP,
      options: {
        host: process.env.NOTIFICATION_SERVICE_HOST || 'localhost',
        port: parseInt(process.env.NOTIFICATION_SERVICE_PORT || '4008', 10),
      },
    },
  );

  // Send HttpExceptions/Prisma errors to the gateway with their status (not a generic 500)
  app.useGlobalFilters(new RpcExceptionsFilter('notification-service'));
  // Restores the caller's correlation id around every handler
  app.useGlobalInterceptors(new CorrelationInterceptor());

  await app.listen();
  new Logger('Bootstrap').log(
    'Notification Service is running on port',
    process.env.NOTIFICATION_SERVICE_PORT || 4008,
  );
}

void bootstrap();
