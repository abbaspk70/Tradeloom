import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { json, urlencoded } from 'express';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Increase body parser limits for large CSV file uploads
  app.use(json({ limit: '50mb' }));
  app.use(urlencoded({ extended: true, limit: '50mb' }));

  // Enable CORS
  app.enableCors({
    origin: process.env.CORS_ORIGINS?.split(',') || '*',
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    credentials: true,
  });

  // Request validation is per-parameter: @ZodBody / @ZodQuery (see decorators/zod.decorator.ts)

  // Global prefix
  app.setGlobalPrefix('api');

  const port = process.env.API_GATEWAY_PORT || 4000;
  await app.listen(port);
  new Logger('Bootstrap').log(`API Gateway is running on port ${port}`);
}

bootstrap();
