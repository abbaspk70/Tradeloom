import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { TENANT_SLUG_HEADER } from '@app/shared';
import { headerValue } from '../guards/gateway-request';
import type { GatewayRequest } from '../guards/gateway-request';

// Authenticated requests use the tenant from the JWT, never the raw header.
// Public requests fall back to the tenant TenantGuard resolved and validated.
export const TenantId = createParamDecorator(
  (data: unknown, ctx: ExecutionContext): string | undefined => {
    const request = ctx.switchToHttp().getRequest<GatewayRequest>();
    return request.user?.tenantId ?? request.tenantId;
  },
);

export const TenantSlug = createParamDecorator(
  (data: unknown, ctx: ExecutionContext): string | undefined => {
    const request = ctx.switchToHttp().getRequest<GatewayRequest>();
    return headerValue(request, TENANT_SLUG_HEADER) || request.tenantSlug;
  },
);
