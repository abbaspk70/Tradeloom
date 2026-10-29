import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { json, urlencoded } from 'express';
import { CorrelationLogger, CORRELATION_ID_HEADER } from '@app/shared';
import { AppModule } from './app.module';
import { correlationIdMiddleware } from './middleware/correlation-id.middleware';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    logger: new CorrelationLogger(),
  });

  // First, so guards and every TCP call run with the request's correlation id
  app.use(correlationIdMiddleware);

  // Increase body parser limits for large CSV file uploads
  app.use(json({ limit: '50mb' }));
  app.use(urlencoded({ extended: true, limit: '50mb' }));

  // Enable CORS
  app.enableCors({
    origin: process.env.CORS_ORIGINS?.split(',') || '*',
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    credentials: true,
    // Lets the frontend read the id it reports with errors
    exposedHeaders: [CORRELATION_ID_HEADER],
  });

  // Request validation is per-parameter: @ZodBody / @ZodQuery (see decorators/zod.decorator.ts)

  // Global prefix
  app.setGlobalPrefix('api');

  const port = process.env.API_GATEWAY_PORT || 4000;
  await app.listen(port);
  new Logger('Bootstrap').log(`API Gateway is running on port ${port}`);
}

void bootstrap();
