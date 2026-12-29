import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { AuthModule } from './auth.module';
import {
  CorrelationInterceptor,
  CorrelationLogger,
  RpcExceptionsFilter,
} from '@app/shared';

async function bootstrap() {
  const app = await NestFactory.createMicroservice<MicroserviceOptions>(
    AuthModule,
    {
      logger: new CorrelationLogger(),
      transport: Transport.TCP,
      options: {
        host: process.env.AUTH_SERVICE_HOST || 'localhost',
        port: parseInt(process.env.AUTH_SERVICE_PORT || '4002', 10),
      },
    },
  );

  // Send HttpExceptions/Prisma errors to the gateway with their status (not a generic 500)
  app.useGlobalFilters(new RpcExceptionsFilter('auth-service'));
  // Restores the caller's correlation id around every handler
  app.useGlobalInterceptors(new CorrelationInterceptor());

  await app.listen();
  new Logger('Bootstrap').log(
    'Auth Service is running on port',
    process.env.AUTH_SERVICE_PORT || 4002,
  );
}

void bootstrap();
