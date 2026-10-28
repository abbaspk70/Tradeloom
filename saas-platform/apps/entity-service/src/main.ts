import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { EntityModule } from './entity.module';
import { RpcExceptionsFilter } from '@app/shared';

async function bootstrap() {
  const app = await NestFactory.createMicroservice<MicroserviceOptions>(
    EntityModule,
    {
      transport: Transport.TCP,
      options: {
        host: process.env.ENTITY_SERVICE_HOST || 'localhost',
        port: parseInt(process.env.ENTITY_SERVICE_PORT || '4003', 10),
      },
    },
  );

  // Send HttpExceptions/Prisma errors to the gateway with their status (not a generic 500)
  app.useGlobalFilters(new RpcExceptionsFilter());

  await app.listen();
  new Logger('Bootstrap').log(
    'Entity Service is running on port',
    process.env.ENTITY_SERVICE_PORT || 4003,
  );
}

bootstrap();
