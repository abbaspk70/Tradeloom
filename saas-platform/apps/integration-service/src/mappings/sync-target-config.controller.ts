import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import {
  SyncTargetConfigService,
  CreateSyncTargetConfigDto,
  UpdateSyncTargetConfigDto,
} from './sync-target-config.service';

@Controller()
export class SyncTargetConfigController {
  constructor(
    private readonly syncTargetConfigService: SyncTargetConfigService,
  ) {}

  @MessagePattern(MESSAGE_PATTERNS.SYNC_TARGET_CONFIG.FIND_ALL)
  async findAll(
    @Payload()
    data: {
      tenantId: string;
      provider?: string;
      resourceType?: string;
    },
  ) {
    return this.syncTargetConfigService.findAll(
      data.tenantId,
      data.provider,
      data.resourceType,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.SYNC_TARGET_CONFIG.FIND_ONE)
  async findOne(@Payload() data: { tenantId: string; id: string }) {
    return this.syncTargetConfigService.findOne(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.SYNC_TARGET_CONFIG.FIND_BY_RESOURCE_TYPE_KEY)
  async findByResourceTypeKey(
    @Payload()
    data: {
      tenantId: string;
      provider: string;
      resourceType: string;
      resourceTypeKey: string;
    },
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
    @Payload() data: { tenantId: string; dto: CreateSyncTargetConfigDto },
  ) {
    return this.syncTargetConfigService.create(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.SYNC_TARGET_CONFIG.UPDATE)
  async update(
    @Payload()
    data: {
      tenantId: string;
      id: string;
      dto: UpdateSyncTargetConfigDto;
    },
  ) {
    return this.syncTargetConfigService.update(
      data.tenantId,
      data.id,
      data.dto,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.SYNC_TARGET_CONFIG.DELETE)
  async remove(@Payload() data: { tenantId: string; id: string }) {
    return this.syncTargetConfigService.remove(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.SYNC_TARGET_CONFIG.UPSERT)
  async upsert(
    @Payload() data: { tenantId: string; dto: CreateSyncTargetConfigDto },
  ) {
    return this.syncTargetConfigService.upsert(data.tenantId, data.dto);
  }
}
