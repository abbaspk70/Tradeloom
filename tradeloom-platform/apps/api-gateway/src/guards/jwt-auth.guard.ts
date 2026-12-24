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
import { API_TOKEN_SCOPES_KEY } from '../decorators/api-token-scopes.decorator';
import { REQUIRED_FEATURE_KEY } from '../decorators/requires-feature.decorator';
import {
  SERVICES,
  MESSAGE_PATTERNS,
  UserRole,
  TENANT_HEADER,
  API_TOKEN_PREFIX,
  sendMessage,
} from '@app/shared';
import type {
  ApiTokenScope,
  AuthenticatedUser,
  TenantFeature,
} from '@app/shared';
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
      const user = token.startsWith(API_TOKEN_PREFIX)
        ? await this.apiTokenUser(token, context)
        : await this.jwtUser(token);
      request.user = user;

      // The tenant always comes from the token; a client-supplied header may only repeat it
      const headerTenantId = headerValue(request, TENANT_HEADER);
      if (headerTenantId && headerTenantId !== user.tenantId) {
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
        if (!requiredRoles.includes(user.role)) {
          // 403, not 401: the person is signed in, only their role is short (a 401
          // would make the frontend renew the session and try again)
          throw new ForbiddenException('Insufficient permissions');
        }
      }

      // The shop's plan (docs/design/chatbot.md § 1); 403 like a role, never 401
      const requiredFeature = this.reflector.getAllAndOverride<
        TenantFeature | undefined
      >(REQUIRED_FEATURE_KEY, [context.getHandler(), context.getClass()]);
      if (requiredFeature && !user.features.includes(requiredFeature)) {
        throw new ForbiddenException(
          `Your shop's plan does not include ${requiredFeature}`,
        );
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

  private async jwtUser(token: string): Promise<AuthenticatedUser> {
    const payload = await sendMessage(
      this.authClient,
      MESSAGE_PATTERNS.AUTH_VALIDATE_TOKEN,
      { token },
    );
    if (!payload) {
      throw new UnauthorizedException('Invalid or expired token');
    }
    return {
      userId: payload.sub,
      email: payload.email,
      tenantId: payload.tenantId,
      role: payload.role,
      features: payload.features,
    };
  }

  /**
   * A personal access token: accepted only on routes marked `@ApiTokenScopes(...)`,
   * and only when it holds every scope listed there. Checked before the token is
   * looked up, so a route closed to tokens never reaches auth-service.
   */
  private async apiTokenUser(
    token: string,
    context: ExecutionContext,
  ): Promise<AuthenticatedUser> {
    const requiredScopes = this.reflector.getAllAndOverride<
      ApiTokenScope[] | undefined
    >(API_TOKEN_SCOPES_KEY, [context.getHandler(), context.getClass()]);
    if (!requiredScopes || requiredScopes.length === 0) {
      throw new ForbiddenException('This endpoint does not accept API tokens');
    }

    const principal = await sendMessage(
      this.authClient,
      MESSAGE_PATTERNS.AUTH_VALIDATE_API_TOKEN,
      { token },
    );
    if (!principal) {
      throw new UnauthorizedException('Invalid, expired or revoked API token');
    }
    const missing = requiredScopes.filter(
      (scope) => !principal.apiTokenScopes.includes(scope),
    );
    if (missing.length > 0) {
      throw new ForbiddenException(
        `API token lacks scope: ${missing.join(', ')}`,
      );
    }
    return {
      userId: principal.userId,
      email: principal.email,
      tenantId: principal.tenantId,
      role: principal.role,
      apiTokenScopes: principal.apiTokenScopes,
      apiTokenId: principal.apiTokenId,
      features: principal.features,
    };
  }

  private extractTokenFromHeader(request: Request): string | undefined {
    const [type, token] = request.headers.authorization?.split(' ') ?? [];
    return type === 'Bearer' ? token : undefined;
  }
}
