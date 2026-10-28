import {
  Injectable,
  CanActivate,
  ExecutionContext,
  BadRequestException,
  Inject,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ClientProxy } from '@nestjs/microservices';
import { firstValueFrom } from 'rxjs';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import {
  SERVICES,
  MESSAGE_PATTERNS,
  TENANT_HEADER,
  TENANT_SLUG_HEADER,
} from '@app/shared';
import type { ITenant } from '@app/shared';

@Injectable()
export class TenantGuard implements CanActivate {
  constructor(
    private reflector: Reflector,
    @Inject(SERVICES.TENANT) private readonly tenantClient: ClientProxy,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const tenantId = request.headers[TENANT_HEADER];
    const tenantSlug = request.headers[TENANT_SLUG_HEADER];

    // Store tenant info in request
    request.tenantId = tenantId;
    request.tenantSlug = tenantSlug;

    // Check if this is a tenant management endpoint (creating/listing tenants)
    // These endpoints don't require tenant context
    const path = request.path || request.url;
    if (path.startsWith('/api/tenants')) {
      return true;
    }

    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    // For public endpoints, tenant context is optional
    if (isPublic && !tenantId && !tenantSlug) {
      return true;
    }

    // For authenticated endpoints, we need tenant context
    if (!tenantId && !tenantSlug) {
      // Will be validated by JWT guard later if not public
      return true;
    }

    try {
      let tenant: ITenant;

      if (tenantId) {
        tenant = await firstValueFrom(
          this.tenantClient.send(MESSAGE_PATTERNS.TENANT_FIND_ONE, {
            id: tenantId,
          }),
        );
      } else if (tenantSlug) {
        tenant = await firstValueFrom(
          this.tenantClient.send(MESSAGE_PATTERNS.TENANT_FIND_BY_SLUG, {
            slug: tenantSlug,
          }),
        );
      } else {
        return true;
      }

      if (!tenant.isActive) {
        throw new BadRequestException('Tenant is inactive');
      }

      // Attach tenant to request
      request.tenant = tenant;
      request.tenantId = tenant.id;

      return true;
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw error;
      }
      throw new BadRequestException('Invalid tenant');
    }
  }
}
