import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { IntegrationLogService } from './integration-log.service';
import {
  MESSAGE_PATTERNS,
} from '@app/shared';
import type {
  CreateIntegrationLogDto,
} from '@app/shared';

@Controller()
export class IntegrationLogController {
  constructor(private readonly integrationLogService: IntegrationLogService) {}

  @MessagePattern(MESSAGE_PATTERNS.INTEGRATION_LOG_CREATE)
  create(@Payload() data: { tenantId: string; dto: CreateIntegrationLogDto }) {
    return this.integrationLogService.create(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.INTEGRATION_LOG_FIND_ALL)
  findAll(@Payload() data: {
    tenantId: string;
    provider?: string;
    level?: string;
    limit?: number;
    offset?: number;
  }) {
    return this.integrationLogService.findAll(
      data.tenantId,
      data.provider,
      data.level,
      data.limit,
      data.offset,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.INTEGRATION_LOG_FIND_BY_RESOURCE)
  findByResource(@Payload() data: {
    tenantId: string;
    resourceType: string;
    resourceId: string;
    limit?: number;
  }) {
    return this.integrationLogService.findByResource(
      data.tenantId,
      data.resourceType,
      data.resourceId,
      data.limit,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.INTEGRATION_LOG_DELETE_OLD)
  deleteOld(@Payload() data: { tenantId: string; olderThanDays: number }) {
    return this.integrationLogService.deleteOld(data.tenantId, data.olderThanDays);
  }
}

