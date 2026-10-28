import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { TENANT_HEADER, TENANT_SLUG_HEADER } from '@app/shared';

export const TenantId = createParamDecorator(
  (data: unknown, ctx: ExecutionContext): string | undefined => {
    const request = ctx.switchToHttp().getRequest();
    return request.headers[TENANT_HEADER] || request.tenantId;
  },
);

export const TenantSlug = createParamDecorator(
  (data: unknown, ctx: ExecutionContext): string | undefined => {
    const request = ctx.switchToHttp().getRequest();
    return request.headers[TENANT_SLUG_HEADER] || request.tenantSlug;
  },
);

