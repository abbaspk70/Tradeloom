import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { IntegrationLogService } from './integration-log.service';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';

@Controller()
export class IntegrationLogController {
  constructor(private readonly integrationLogService: IntegrationLogService) {}

  @MessagePattern(MESSAGE_PATTERNS.INTEGRATION_LOG_CREATE)
  create(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.INTEGRATION_LOG_CREATE>,
  ) {
    return this.integrationLogService.create(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.INTEGRATION_LOG_FIND_ALL)
  findAll(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.INTEGRATION_LOG_FIND_ALL>,
  ) {
    return this.integrationLogService.findAll(
      data.tenantId,
      data.provider,
      data.level,
      data.limit,
      data.offset,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.INTEGRATION_LOG_FIND_BY_RESOURCE)
  findByResource(
    @Payload()
    data: MessagePayload<
      typeof MESSAGE_PATTERNS.INTEGRATION_LOG_FIND_BY_RESOURCE
    >,
  ) {
    return this.integrationLogService.findByResource(
      data.tenantId,
      data.resourceType,
      data.resourceId,
      data.limit,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.INTEGRATION_LOG_DELETE_OLD)
  deleteOld(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.INTEGRATION_LOG_DELETE_OLD>,
  ) {
    return this.integrationLogService.deleteOld(
      data.tenantId,
      data.olderThanDays,
    );
  }
}
