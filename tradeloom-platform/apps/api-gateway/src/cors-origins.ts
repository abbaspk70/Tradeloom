import type {
  CorsOptions,
  CorsOptionsDelegate,
} from '@nestjs/common/interfaces/external/cors-options.interface';
import { CORRELATION_ID_HEADER } from '@app/shared';

/** The dev frontend; production must name its origins in CORS_ORIGINS. */
export const DEV_CORS_ORIGINS = [
  'http://localhost:4010',
  'http://127.0.0.1:4010',
];

/**
 * The origins allowed to call the API with credentials. Unset in production is a
 * start-up error (root rule 10), never "any origin".
 */
export function corsOrigins(env: {
  CORS_ORIGINS?: string;
  NODE_ENV?: string;
}): string[] {
  const configured = (env.CORS_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  if (configured.length > 0) return configured;
  if (env.NODE_ENV === 'production') {
    throw new Error('CORS_ORIGINS must be set in production');
  }
  return DEV_CORS_ORIGINS;
}

/** The chat widget's public routes (docs/design/chatbot.md § 5), called from shops' websites */
export const WIDGET_PATH_PREFIX = '/api/chat/widget/';

/**
 * CORS per route: the app's origins with credentials everywhere, except the widget's
 * routes, which any website may call without credentials. chat-service then accepts
 * only the shop's allowed websites (the Origin header), so the browser's check is not
 * the one that protects them.
 */
export function corsOptions(env: {
  CORS_ORIGINS?: string;
  NODE_ENV?: string;
}): CorsOptionsDelegate<{ url?: string }> {
  const app: CorsOptions = {
    origin: corsOrigins(env),
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    credentials: true,
    // Lets the frontend read the id it reports with errors
    exposedHeaders: [CORRELATION_ID_HEADER],
  };
  const widget: CorsOptions = {
    origin: true,
    methods: ['GET', 'POST', 'OPTIONS'],
    credentials: false,
    exposedHeaders: [CORRELATION_ID_HEADER],
    maxAge: 600,
  };
  return (request, callback) =>
    callback(null, request.url?.startsWith(WIDGET_PATH_PREFIX) ? widget : app);
}
