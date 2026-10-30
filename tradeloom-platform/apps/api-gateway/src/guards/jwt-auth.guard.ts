import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
  ForbiddenException,
  Inject,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ClientProxy } from '@nestjs/microservices';

import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { ROLES_KEY } from '../decorators/roles.decorator';
import {
  SERVICES,
  MESSAGE_PATTERNS,
  UserRole,
  TENANT_HEADER,
  sendMessage,
} from '@app/shared';
import type { AuthenticatedUser } from '@app/shared';
import type { Request } from 'express';
import { headerValue } from './gateway-request';
import type { GatewayRequest } from './gateway-request';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private reflector: Reflector,
    @Inject(SERVICES.AUTH) private readonly authClient: ClientProxy,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<GatewayRequest>();
    const token = this.extractTokenFromHeader(request);

    if (!token) {
      throw new UnauthorizedException('No authentication token provided');
    }

    try {
      const payload = await sendMessage(
        this.authClient,
        MESSAGE_PATTERNS.AUTH_VALIDATE_TOKEN,
        { token },
      );

      if (!payload) {
        throw new UnauthorizedException('Invalid or expired token');
      }

      // Attach user to request
      const user: AuthenticatedUser = {
        userId: payload.sub,
        email: payload.email,
        tenantId: payload.tenantId,
        role: payload.role,
      };
      request.user = user;

      // The tenant always comes from the token; a client-supplied header may only repeat it
      const headerTenantId = headerValue(request, TENANT_HEADER);
      if (headerTenantId && headerTenantId !== payload.tenantId) {
        throw new ForbiddenException(
          'Tenant header does not match the authenticated user',
        );
      }

      // Check roles if specified
      const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(
        ROLES_KEY,
        [context.getHandler(), context.getClass()],
      );

      if (requiredRoles && requiredRoles.length > 0) {
        if (!requiredRoles.includes(payload.role)) {
          throw new UnauthorizedException('Insufficient permissions');
        }
      }

      return true;
    } catch (error) {
      if (
        error instanceof UnauthorizedException ||
        error instanceof ForbiddenException
      ) {
        throw error;
      }
      throw new UnauthorizedException('Authentication failed');
    }
  }

  private extractTokenFromHeader(request: Request): string | undefined {
    const [type, token] = request.headers.authorization?.split(' ') ?? [];
    return type === 'Bearer' ? token : undefined;
  }
}
