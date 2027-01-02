import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { json, raw, urlencoded } from 'express';
import helmet from 'helmet';
import { CorrelationLogger } from '@app/shared';
import { AppModule } from './app.module';
import { STRIPE_WEBHOOK_ROUTE } from './controllers/stripe-webhook.controller';
import { corsOptions } from './cors-origins';
import { correlationIdMiddleware } from './middleware/correlation-id.middleware';

const BODY_LIMIT = '1mb';
const IMPORT_BODY_LIMIT = '50mb';
const LARGE_BODY_ROUTES = [
  '/entities/import',
  '/nodes/import',
  '/services/bulk-import',
  '/service-templates/bulk-import',
  // A plan may give a chat up to MAX_PLAN_CHAT_SERVICES services (about 1.3 kB each)
  '/chat/services/import',
  '/owner/demos/:tenantId/services/import',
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
  // Stripe signs the exact bytes it sends: its webhook keeps the body raw (a Buffer)
  app.use(STRIPE_WEBHOOK_ROUTE, raw({ type: '*/*', limit: BODY_LIMIT }));
  app.use(json({ limit: BODY_LIMIT }));
  app.use(urlencoded({ extended: true, limit: BODY_LIMIT }));

  // CORS: the app's origins, and any website for the chat widget's routes
  app.enableCors(corsOptions(process.env));

  // Request validation is per-parameter: @ZodBody / @ZodQuery (see decorators/zod.decorator.ts)

  // Global prefix
  app.setGlobalPrefix('api');

  const port = process.env.API_GATEWAY_PORT || 4000;
  await app.listen(port);
  new Logger('Bootstrap').log(`API Gateway is running on port ${port}`);
}

void bootstrap();
