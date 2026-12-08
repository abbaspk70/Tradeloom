import {
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { Throttle } from '@nestjs/throttler';
import {
  MESSAGE_PATTERNS,
  OAuthAuthorizeSchema,
  OAuthRevokeSchema,
  OAuthTokenSchema,
  RegisterOAuthClientSchema,
  SERVICES,
  sendMessage,
} from '@app/shared';
import type {
  AuthenticatedUser,
  OAuthAuthorizeDto,
  OAuthRevokeDto,
  OAuthTokenDto,
  RegisterOAuthClientDto,
} from '@app/shared';
import { ApiTokenScopes } from '../decorators/api-token-scopes.decorator';
import { CurrentUser } from '../decorators/current-user.decorator';
import { Public } from '../decorators/public.decorator';
import { ZodBody } from '../decorators/zod.decorator';
import { PASSWORD_THROTTLE, REFRESH_THROTTLE } from '../throttle';

/**
 * The hosted connector's sign-in (docs/design/content-agent.md 4a). The connector
 * speaks OAuth to Claude and calls these; the consent page calls `authorize` with the
 * signed-in person's session. Registration, tokens and revoking are public, as OAuth
 * requires (the client has no account), and rate-limited.
 */
@Controller('oauth')
export class OAuthController {
  constructor(
    @Inject(SERVICES.AUTH) private readonly authClient: ClientProxy,
  ) {}

  @Public()
  @Throttle(PASSWORD_THROTTLE)
  @Post('clients')
  async register(
    @ZodBody(RegisterOAuthClientSchema) dto: RegisterOAuthClientDto,
  ) {
    return sendMessage(
      this.authClient,
      MESSAGE_PATTERNS.OAUTH_CLIENT_REGISTER,
      dto,
    );
  }

  /** Name and redirect addresses (the connector's checks, the consent page's title) */
  @Public()
  @Get('clients/:clientId')
  async getClient(@Param('clientId') clientId: string) {
    return sendMessage(this.authClient, MESSAGE_PATTERNS.OAUTH_CLIENT_GET, {
      clientId,
    });
  }

  /**
   * The consent page: the signed-in person allows or denies. Answers where to send
   * the browser. Never with an API token: a connection cannot make another.
   */
  @Post('authorize')
  @HttpCode(HttpStatus.OK)
  async authorize(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(OAuthAuthorizeSchema) dto: OAuthAuthorizeDto,
  ) {
    return sendMessage(this.authClient, MESSAGE_PATTERNS.OAUTH_AUTHORIZE, {
      tenantId: user.tenantId,
      userId: user.userId,
      dto,
    });
  }

  @Public()
  @Throttle(REFRESH_THROTTLE)
  @Post('token')
  @HttpCode(HttpStatus.OK)
  async token(@ZodBody(OAuthTokenSchema) dto: OAuthTokenDto) {
    return sendMessage(this.authClient, MESSAGE_PATTERNS.OAUTH_TOKEN, dto);
  }

  @Public()
  @Throttle(REFRESH_THROTTLE)
  @Post('revoke')
  @HttpCode(HttpStatus.OK)
  async revoke(@ZodBody(OAuthRevokeSchema) dto: OAuthRevokeDto) {
    return sendMessage(this.authClient, MESSAGE_PATTERNS.OAUTH_REVOKE, dto);
  }

  /** The connector's check of a request's access token (scopes, expiry, client) */
  @ApiTokenScopes('content:read')
  @Get('token-info')
  async tokenInfo(@CurrentUser() user: AuthenticatedUser) {
    if (!user.apiTokenId) {
      throw new ForbiddenException('Only for API tokens');
    }
    return sendMessage(this.authClient, MESSAGE_PATTERNS.OAUTH_TOKEN_INFO, {
      tenantId: user.tenantId,
      apiTokenId: user.apiTokenId,
    });
  }
}
