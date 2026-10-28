import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { NodeModule } from './node.module';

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

  await app.listen();
  console.log('Node Service is running on port', process.env.NODE_SERVICE_PORT || 4004);
}

bootstrap();

