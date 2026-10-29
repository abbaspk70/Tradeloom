import type { NextFunction, Request, Response } from 'express';
import {
  CORRELATION_ID_HEADER,
  normalizeCorrelationId,
  runWithCorrelationId,
} from '@app/shared';

/**
 * Assigns the request's correlation id (a valid incoming x-correlation-id, else a new
 * one), returns it in the response header and makes it current for the rest of the
 * request. Registered with app.use() so it wraps guards too: JwtAuthGuard already
 * calls auth-service.
 */
export function correlationIdMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const correlationId = normalizeCorrelationId(
    req.headers[CORRELATION_ID_HEADER],
  );
  res.setHeader(CORRELATION_ID_HEADER, correlationId);
  runWithCorrelationId(correlationId, next);
}
