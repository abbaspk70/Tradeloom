import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { json, urlencoded } from 'express';
import { CorrelationLogger, CORRELATION_ID_HEADER } from '@app/shared';
import { AppModule } from './app.module';
import { corsOrigins } from './cors-origins';
import { correlationIdMiddleware } from './middleware/correlation-id.middleware';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: new CorrelationLogger(),
  });

  // Behind a load balancer or proxy, the rate limit must see the client's IP, not the
  // proxy's: TRUST_PROXY is the number of proxies in front (Express "trust proxy").
  // Unset, X-Forwarded-For is ignored, so a client cannot pick its own IP.
  const trustedProxies = Number(process.env.TRUST_PROXY ?? 0);
  if (trustedProxies > 0) app.set('trust proxy', trustedProxies);

  // First, so guards and every TCP call run with the request's correlation id
  app.use(correlationIdMiddleware);

  // Increase body parser limits for large CSV file uploads
  app.use(json({ limit: '50mb' }));
  app.use(urlencoded({ extended: true, limit: '50mb' }));

  // Enable CORS
  app.enableCors({
    origin: corsOrigins(process.env),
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
