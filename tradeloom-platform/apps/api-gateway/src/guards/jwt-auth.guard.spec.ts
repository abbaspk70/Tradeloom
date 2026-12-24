import {
  ForbiddenException,
  UnauthorizedException,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { ClientProxy } from '@nestjs/microservices';
import { of } from 'rxjs';
import { MESSAGE_PATTERNS, UserRole } from '@app/shared';
import type { ApiTokenScope, AuthenticatedUser } from '@app/shared';
import { JwtAuthGuard } from './jwt-auth.guard';
import { ApiTokenScopes } from '../decorators/api-token-scopes.decorator';
import { Roles } from '../decorators/roles.decorator';
import { RequiresFeature } from '../decorators/requires-feature.decorator';

const jwtPayload = {
  sub: 'u1',
  email: 'owner@example.test',
  tenantId: 't1',
  role: UserRole.TENANT_ADMIN,
  features: ['catalog'],
};

function principal(scopes: ApiTokenScope[]) {
  return {
    userId: 'u1',
    email: 'owner@example.test',
    tenantId: 't1',
    role: UserRole.TENANT_ADMIN,
    apiTokenId: 'tok1',
    apiTokenScopes: scopes,
    features: ['catalog'],
  };
}

// Route handlers carrying the metadata the guard reads
class Routes {
  open() {}
  @ApiTokenScopes('content:read')
  read() {}
  @ApiTokenScopes('content:read', 'pages:draft')
  draft() {}
  @Roles(UserRole.SUPER_ADMIN)
  @ApiTokenScopes('content:read')
  superAdminRead() {}
  @RequiresFeature('catalog')
  @ApiTokenScopes('content:read')
  catalogRead() {}
  @RequiresFeature('trade_in')
  @ApiTokenScopes('content:read')
  tradeInRead() {}
}

/** The route method, as Nest passes it to the guard (metadata is read from it). */
function handlerOf(name: keyof Routes): () => void {
  return Object.getOwnPropertyDescriptor(Routes.prototype, name)
    ?.value as () => void;
}

describe('JwtAuthGuard', () => {
  const send = jest.fn();
  const authClient = { send } as unknown as ClientProxy;
  const guard = new JwtAuthGuard(new Reflector(), authClient);

  function run(
    handler: keyof Routes,
    authorization: string,
    headers: Record<string, string> = {},
  ) {
    const request: {
      headers: Record<string, string>;
      user?: AuthenticatedUser;
    } = { headers: { authorization, ...headers } };
    const context = {
      getHandler: () => handlerOf(handler),
      getClass: () => Routes,
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
    return { request, result: guard.canActivate(context) };
  }

  /** Answers the validate patterns as auth-service would. */
  function authAnswers(answers: { jwt?: unknown; apiToken?: unknown }) {
    send.mockImplementation((pattern: string) =>
      of(
        pattern === MESSAGE_PATTERNS.AUTH_VALIDATE_API_TOKEN
          ? (answers.apiToken ?? null)
          : (answers.jwt ?? null),
      ),
    );
  }

  beforeEach(() => send.mockReset());

  /** The patterns sent to auth-service, in order. */
  const sentPatterns = () =>
    (send.mock.calls as [string, unknown][]).map(([pattern]) => pattern);

  it('accepts a login token on any route, without scopes', async () => {
    authAnswers({ jwt: jwtPayload });
    const { request, result } = run('open', 'Bearer eyJ.jwt.sig');
    await expect(result).resolves.toBe(true);
    expect(request.user).toEqual({
      userId: 'u1',
      email: 'owner@example.test',
      tenantId: 't1',
      role: UserRole.TENANT_ADMIN,
      features: ['catalog'],
    });
    expect(sentPatterns()).toEqual([MESSAGE_PATTERNS.AUTH_VALIDATE_TOKEN]);
  });

  it('refuses an API token on a route not open to tokens, without a lookup', async () => {
    authAnswers({ apiToken: principal(['content:read', 'pages:draft']) });
    await expect(run('open', 'Bearer tl_pat_x').result).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(send).not.toHaveBeenCalled();
  });

  it('accepts an API token holding the route’s scope', async () => {
    authAnswers({ apiToken: principal(['content:read']) });
    const { request, result } = run('read', 'Bearer tl_pat_x');
    await expect(result).resolves.toBe(true);
    expect(request.user?.tenantId).toBe('t1');
    expect(request.user?.apiTokenScopes).toEqual(['content:read']);
    expect(request.user?.apiTokenId).toBe('tok1');
    expect(sentPatterns()).toEqual([MESSAGE_PATTERNS.AUTH_VALIDATE_API_TOKEN]);
  });

  it('refuses an API token missing one of the route’s scopes', async () => {
    authAnswers({ apiToken: principal(['content:read']) });
    await expect(run('draft', 'Bearer tl_pat_x').result).rejects.toThrow(
      'API token lacks scope: pages:draft',
    );
  });

  it('refuses an unknown, revoked or expired API token', async () => {
    authAnswers({ apiToken: null });
    await expect(run('read', 'Bearer tl_pat_x').result).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('never treats an API token as a JWT', async () => {
    authAnswers({ jwt: jwtPayload, apiToken: null });
    await expect(run('read', 'Bearer tl_pat_x').result).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(sentPatterns()).toEqual([MESSAGE_PATTERNS.AUTH_VALIDATE_API_TOKEN]);
  });

  it('still applies roles to API tokens', async () => {
    authAnswers({ apiToken: principal(['content:read']) });
    await expect(
      run('superAdminRead', 'Bearer tl_pat_x').result,
    ).rejects.toThrow('Insufficient permissions');
  });

  it('refuses a tenant header that differs from the API token’s tenant', async () => {
    authAnswers({ apiToken: principal(['content:read']) });
    await expect(
      run('read', 'Bearer tl_pat_x', { 'x-tenant-id': 't2' }).result,
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('lets a shop in on a route of a feature its plan has', async () => {
    authAnswers({ jwt: jwtPayload });
    await expect(run('catalogRead', 'Bearer eyJ.jwt.sig').result).resolves.toBe(
      true,
    );
  });

  it('refuses a route of a feature the plan lacks with 403, for logins and tokens', async () => {
    authAnswers({ jwt: jwtPayload, apiToken: principal(['content:read']) });
    await expect(
      run('tradeInRead', 'Bearer eyJ.jwt.sig').result,
    ).rejects.toThrow("Your shop's plan does not include trade_in");
    await expect(
      run('tradeInRead', 'Bearer tl_pat_x').result,
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
