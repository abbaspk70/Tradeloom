import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { ServiceModule } from './service.module';

async function bootstrap() {
  const app = await NestFactory.createMicroservice<MicroserviceOptions>(
    ServiceModule,
    {
      transport: Transport.TCP,
      options: {
        host: process.env.SERVICE_SERVICE_HOST || 'localhost',
        port: parseInt(process.env.SERVICE_SERVICE_PORT || '4006', 10),
      },
    },
  );

  await app.listen();
  console.log('Service Service is running on port', process.env.SERVICE_SERVICE_PORT || 4006);
}

bootstrap();

