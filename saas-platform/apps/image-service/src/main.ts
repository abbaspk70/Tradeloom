import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { ImageModule } from './image.module';

async function bootstrap() {
  const app = await NestFactory.createMicroservice<MicroserviceOptions>(
    ImageModule,
    {
      transport: Transport.TCP,
      options: {
        host: process.env.IMAGE_SERVICE_HOST || 'localhost',
        port: parseInt(process.env.IMAGE_SERVICE_PORT || '4005', 10),
      },
    },
  );

  await app.listen();
  console.log('Image Service is running on port', process.env.IMAGE_SERVICE_PORT || 4005);
}

bootstrap();

