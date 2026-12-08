import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';
import { ApiTokenService } from './api-token.service';

// Personal access tokens (ApiTokenService); the gateway calls validate on every token request
@Controller()
export class ApiTokenController {
  constructor(private readonly apiTokenService: ApiTokenService) {}

  @MessagePattern(MESSAGE_PATTERNS.AUTH_VALIDATE_API_TOKEN)
  validate(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.AUTH_VALIDATE_API_TOKEN>,
  ) {
    return this.apiTokenService.validate(data.token);
  }

  @MessagePattern(MESSAGE_PATTERNS.AUTH_API_TOKEN_CREATE)
  create(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.AUTH_API_TOKEN_CREATE>,
  ) {
    return this.apiTokenService.create(data.tenantId, data.userId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.AUTH_API_TOKEN_FIND_ALL)
  findAll(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.AUTH_API_TOKEN_FIND_ALL>,
  ) {
    return this.apiTokenService.findAll(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.AUTH_API_TOKEN_REVOKE)
  revoke(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.AUTH_API_TOKEN_REVOKE>,
  ) {
    return this.apiTokenService.revoke(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.AUTH_API_TOKEN_FIND_OWN)
  findOwn(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.AUTH_API_TOKEN_FIND_OWN>,
  ) {
    return this.apiTokenService.findOwn(data.tenantId, data.userId);
  }

  @MessagePattern(MESSAGE_PATTERNS.AUTH_API_TOKEN_REVOKE_OWN)
  revokeOwn(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.AUTH_API_TOKEN_REVOKE_OWN>,
  ) {
    return this.apiTokenService.revokeOwn(data.tenantId, data.userId, data.id);
  }
}
