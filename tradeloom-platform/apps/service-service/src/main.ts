import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { ServiceModule } from './service.module';
import {
  CorrelationInterceptor,
  CorrelationLogger,
  RpcExceptionsFilter,
} from '@app/shared';

async function bootstrap() {
  const app = await NestFactory.createMicroservice<MicroserviceOptions>(
    ServiceModule,
    {
      logger: new CorrelationLogger(),
      transport: Transport.TCP,
      options: {
        host: process.env.SERVICE_SERVICE_HOST || 'localhost',
        port: parseInt(process.env.SERVICE_SERVICE_PORT || '4006', 10),
      },
    },
  );

  // Send HttpExceptions/Prisma errors to the gateway with their status (not a generic 500)
  app.useGlobalFilters(new RpcExceptionsFilter('service-service'));
  // Restores the caller's correlation id around every handler
  app.useGlobalInterceptors(new CorrelationInterceptor());

  await app.listen();
  new Logger('Bootstrap').log(
    'Service Service is running on port',
    process.env.SERVICE_SERVICE_PORT || 4006,
  );
}

void bootstrap();
