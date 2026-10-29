import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { ExternalConnectionService } from './external-connection.service';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';

@Controller()
export class ExternalConnectionController {
  constructor(
    private readonly externalConnectionService: ExternalConnectionService,
  ) {}

  @MessagePattern(MESSAGE_PATTERNS.EXTERNAL_CONNECTION_CREATE)
  create(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.EXTERNAL_CONNECTION_CREATE>,
  ) {
    return this.externalConnectionService.create(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.EXTERNAL_CONNECTION_FIND_ALL)
  findAll(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.EXTERNAL_CONNECTION_FIND_ALL>,
  ) {
    return this.externalConnectionService.findAll(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.EXTERNAL_CONNECTION_FIND_ONE)
  findOne(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.EXTERNAL_CONNECTION_FIND_ONE>,
  ) {
    return this.externalConnectionService.findOne(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.EXTERNAL_CONNECTION_FIND_BY_PROVIDER)
  findByProvider(
    @Payload()
    data: MessagePayload<
      typeof MESSAGE_PATTERNS.EXTERNAL_CONNECTION_FIND_BY_PROVIDER
    >,
  ) {
    return this.externalConnectionService.findByProvider(
      data.tenantId,
      data.provider,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.EXTERNAL_CONNECTION_UPDATE)
  update(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.EXTERNAL_CONNECTION_UPDATE>,
  ) {
    return this.externalConnectionService.update(
      data.tenantId,
      data.id,
      data.dto,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.EXTERNAL_CONNECTION_DELETE)
  remove(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.EXTERNAL_CONNECTION_DELETE>,
  ) {
    return this.externalConnectionService.remove(data.tenantId, data.id);
  }
}
