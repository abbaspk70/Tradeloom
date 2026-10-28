import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { SyncResourceService } from './sync-resource.service';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { CreateSyncResourceDto, UpdateSyncResourceDto } from '@app/shared';

@Controller()
export class SyncResourceController {
  constructor(private readonly syncResourceService: SyncResourceService) {}

  @MessagePattern(MESSAGE_PATTERNS.SYNC_RESOURCE_CREATE)
  create(@Payload() data: { tenantId: string; dto: CreateSyncResourceDto }) {
    return this.syncResourceService.create(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.SYNC_RESOURCE_FIND_ALL)
  findAll(
    @Payload()
    data: {
      tenantId: string;
      provider?: string;
      syncStatus?: string;
    },
  ) {
    return this.syncResourceService.findAll(
      data.tenantId,
      data.provider,
      data.syncStatus,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.SYNC_RESOURCE_FIND_ONE)
  findOne(@Payload() data: { tenantId: string; id: string }) {
    return this.syncResourceService.findOne(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.SYNC_RESOURCE_FIND_BY_RESOURCE)
  findByResource(
    @Payload()
    data: {
      tenantId: string;
      provider: string;
      resourceType: string;
      resourceId: string;
      targetType: string;
    },
  ) {
    return this.syncResourceService.findByResource(
      data.tenantId,
      data.provider,
      data.resourceType,
      data.resourceId,
      data.targetType,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.SYNC_RESOURCE_UPDATE)
  update(
    @Payload()
    data: {
      tenantId: string;
      id: string;
      dto: UpdateSyncResourceDto;
    },
  ) {
    return this.syncResourceService.update(data.tenantId, data.id, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.SYNC_RESOURCE_DELETE)
  remove(@Payload() data: { tenantId: string; id: string }) {
    return this.syncResourceService.remove(data.tenantId, data.id);
  }
}
