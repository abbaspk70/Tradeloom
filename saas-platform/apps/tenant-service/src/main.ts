import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { TenantModule } from './tenant.module';
import { RpcExceptionsFilter } from '@app/shared';

async function bootstrap() {
  const app = await NestFactory.createMicroservice<MicroserviceOptions>(
    TenantModule,
    {
      transport: Transport.TCP,
      options: {
        host: process.env.TENANT_SERVICE_HOST || 'localhost',
        port: parseInt(process.env.TENANT_SERVICE_PORT || '4001', 10),
      },
    },
  );

  // Send HttpExceptions/Prisma errors to the gateway with their status (not a generic 500)
  app.useGlobalFilters(new RpcExceptionsFilter());

  await app.listen();
  new Logger('Bootstrap').log(
    'Tenant Service is running on port',
    process.env.TENANT_SERVICE_PORT || 4001,
  );
}

bootstrap();
