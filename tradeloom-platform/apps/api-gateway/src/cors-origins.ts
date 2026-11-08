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
