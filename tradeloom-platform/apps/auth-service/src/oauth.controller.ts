import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';
import { OAuthService } from './oauth.service';

// The hosted connector's sign-in (OAuthService)
@Controller()
export class OAuthController {
  constructor(private readonly oauth: OAuthService) {}

  @MessagePattern(MESSAGE_PATTERNS.OAUTH_CLIENT_REGISTER)
  register(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.OAUTH_CLIENT_REGISTER>,
  ) {
    return this.oauth.registerClient(data);
  }

  @MessagePattern(MESSAGE_PATTERNS.OAUTH_CLIENT_GET)
  getClient(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.OAUTH_CLIENT_GET>,
  ) {
    return this.oauth.getClient(data.clientId);
  }

  @MessagePattern(MESSAGE_PATTERNS.OAUTH_AUTHORIZE)
  authorize(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.OAUTH_AUTHORIZE>,
  ) {
    return this.oauth.authorize(data.tenantId, data.userId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.OAUTH_TOKEN)
  token(@Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.OAUTH_TOKEN>) {
    return this.oauth.token(data);
  }

  @MessagePattern(MESSAGE_PATTERNS.OAUTH_REVOKE)
  revoke(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.OAUTH_REVOKE>,
  ) {
    return this.oauth.revoke(data.clientId, data.token);
  }

  @MessagePattern(MESSAGE_PATTERNS.OAUTH_TOKEN_INFO)
  tokenInfo(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.OAUTH_TOKEN_INFO>,
  ) {
    return this.oauth.tokenInfo(data.tenantId, data.apiTokenId);
  }
}
