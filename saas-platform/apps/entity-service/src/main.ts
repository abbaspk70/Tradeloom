import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { EntityModule } from './entity.module';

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

  await app.listen();
  console.log('Entity Service is running on port', process.env.ENTITY_SERVICE_PORT || 4003);
}

bootstrap();

