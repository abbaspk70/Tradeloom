import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import { SyncTargetConfigService } from './sync-target-config.service';
import type { MessagePayload } from '@app/shared';

@Controller()
export class SyncTargetConfigController {
  constructor(
    private readonly syncTargetConfigService: SyncTargetConfigService,
  ) {}

  @MessagePattern(MESSAGE_PATTERNS.SYNC_TARGET_CONFIG.FIND_ALL)
  async findAll(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.SYNC_TARGET_CONFIG.FIND_ALL>,
  ) {
    return this.syncTargetConfigService.findAll(
      data.tenantId,
      data.provider,
      data.resourceType,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.SYNC_TARGET_CONFIG.FIND_ONE)
  async findOne(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.SYNC_TARGET_CONFIG.FIND_ONE>,
  ) {
    return this.syncTargetConfigService.findOne(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.SYNC_TARGET_CONFIG.FIND_BY_RESOURCE_TYPE_KEY)
  async findByResourceTypeKey(
    @Payload()
    data: MessagePayload<
      typeof MESSAGE_PATTERNS.SYNC_TARGET_CONFIG.FIND_BY_RESOURCE_TYPE_KEY
    >,
  ) {
    return this.syncTargetConfigService.findByResourceTypeKey(
      data.tenantId,
      data.provider,
      data.resourceType,
      data.resourceTypeKey,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.SYNC_TARGET_CONFIG.CREATE)
  async create(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.SYNC_TARGET_CONFIG.CREATE>,
  ) {
    return this.syncTargetConfigService.create(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.SYNC_TARGET_CONFIG.UPDATE)
  async update(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.SYNC_TARGET_CONFIG.UPDATE>,
  ) {
    return this.syncTargetConfigService.update(
      data.tenantId,
      data.id,
      data.dto,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.SYNC_TARGET_CONFIG.DELETE)
  async remove(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.SYNC_TARGET_CONFIG.DELETE>,
  ) {
    return this.syncTargetConfigService.remove(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.SYNC_TARGET_CONFIG.UPSERT)
  async upsert(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.SYNC_TARGET_CONFIG.UPSERT>,
  ) {
    return this.syncTargetConfigService.upsert(data.tenantId, data.dto);
  }
}
