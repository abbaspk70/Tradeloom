import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { NodeModule } from './node.module';
import { RpcExceptionsFilter } from '@app/shared';

async function bootstrap() {
  const app = await NestFactory.createMicroservice<MicroserviceOptions>(
    NodeModule,
    {
      transport: Transport.TCP,
      options: {
        host: process.env.NODE_SERVICE_HOST || 'localhost',
        port: parseInt(process.env.NODE_SERVICE_PORT || '4004', 10),
      },
    },
  );

  // Send HttpExceptions/Prisma errors to the gateway with their status (not a generic 500)
  app.useGlobalFilters(new RpcExceptionsFilter());

  await app.listen();
  new Logger('Bootstrap').log(
    'Node Service is running on port',
    process.env.NODE_SERVICE_PORT || 4004,
  );
}

bootstrap();
