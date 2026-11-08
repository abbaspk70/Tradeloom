import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { json, urlencoded } from 'express';
import helmet from 'helmet';
import { CorrelationLogger, CORRELATION_ID_HEADER } from '@app/shared';
import { AppModule } from './app.module';
import { corsOrigins } from './cors-origins';
import { correlationIdMiddleware } from './middleware/correlation-id.middleware';

const BODY_LIMIT = '1mb';
const IMPORT_BODY_LIMIT = '50mb';
const LARGE_BODY_ROUTES = [
  '/entities/import',
  '/nodes/import',
  '/services/bulk-import',
  '/service-templates/bulk-import',
];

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

  // Security headers (nosniff, HSTS, frame and referrer policy). The API serves JSON
  // only, so its content security policy is the strict default.
  app.use(helmet());

  // CSV imports send the whole file as JSON; every other body is small. A parser
  // that ran first marks the body parsed, so the 1 MB parser skips these routes.
  for (const route of LARGE_BODY_ROUTES) {
    app.use(`/api${route}`, json({ limit: IMPORT_BODY_LIMIT }));
  }
  app.use(json({ limit: BODY_LIMIT }));
  app.use(urlencoded({ extended: true, limit: BODY_LIMIT }));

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
