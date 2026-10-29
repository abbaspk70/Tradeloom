import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { SyncResourceService } from './sync-resource.service';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';

@Controller()
export class SyncResourceController {
  constructor(private readonly syncResourceService: SyncResourceService) {}

  @MessagePattern(MESSAGE_PATTERNS.SYNC_RESOURCE_CREATE)
  create(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.SYNC_RESOURCE_CREATE>,
  ) {
    return this.syncResourceService.create(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.SYNC_RESOURCE_FIND_ALL)
  findAll(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.SYNC_RESOURCE_FIND_ALL>,
  ) {
    return this.syncResourceService.findAll(
      data.tenantId,
      data.provider,
      data.syncStatus,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.SYNC_RESOURCE_FIND_ONE)
  findOne(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.SYNC_RESOURCE_FIND_ONE>,
  ) {
    return this.syncResourceService.findOne(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.SYNC_RESOURCE_FIND_BY_RESOURCE)
  findByResource(
    @Payload()
    data: MessagePayload<
      typeof MESSAGE_PATTERNS.SYNC_RESOURCE_FIND_BY_RESOURCE
    >,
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
    data: MessagePayload<typeof MESSAGE_PATTERNS.SYNC_RESOURCE_UPDATE>,
  ) {
    return this.syncResourceService.update(data.tenantId, data.id, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.SYNC_RESOURCE_DELETE)
  remove(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.SYNC_RESOURCE_DELETE>,
  ) {
    return this.syncResourceService.remove(data.tenantId, data.id);
  }
}
