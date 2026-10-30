import type { Request } from 'express';
import type { AuthenticatedUser, TenantRecord } from '@app/shared';

/** The Express request with what TenantGuard and JwtAuthGuard attach to it. */
export interface GatewayRequest extends Request {
  user?: AuthenticatedUser;
  tenant?: TenantRecord;
  tenantId?: string;
  tenantSlug?: string;
}

/**
 * A request header as one string. Node joins repeated custom headers with ", ",
 * so only a few built-in headers ever arrive as arrays; take the first then.
 */
export function headerValue(
  request: Request,
  name: string,
): string | undefined {
  const value = request.headers[name];
  return Array.isArray(value) ? value[0] : value;
}
