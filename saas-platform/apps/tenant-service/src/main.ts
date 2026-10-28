import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { TenantModule } from './tenant.module';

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

  await app.listen();
  console.log('Tenant Service is running on port', process.env.TENANT_SERVICE_PORT || 4001);
}

bootstrap();

