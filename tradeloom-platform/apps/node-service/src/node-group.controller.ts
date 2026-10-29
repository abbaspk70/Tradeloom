import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { NodeGroupService } from './node-group.service';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';

@Controller()
export class NodeGroupController {
  constructor(private readonly nodeGroupService: NodeGroupService) {}

  @MessagePattern(MESSAGE_PATTERNS.NODE_GROUP_CREATE)
  create(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.NODE_GROUP_CREATE>,
  ) {
    return this.nodeGroupService.create(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.NODE_GROUP_FIND_ALL)
  findAll(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.NODE_GROUP_FIND_ALL>,
  ) {
    return this.nodeGroupService.findAll(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.NODE_GROUP_FIND_ONE)
  findOne(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.NODE_GROUP_FIND_ONE>,
  ) {
    return this.nodeGroupService.findOne(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.NODE_GROUP_UPDATE)
  update(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.NODE_GROUP_UPDATE>,
  ) {
    return this.nodeGroupService.update(data.tenantId, data.id, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.NODE_GROUP_REORDER)
  reorder(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.NODE_GROUP_REORDER>,
  ) {
    return this.nodeGroupService.reorder(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.NODE_GROUP_DELETE)
  delete(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.NODE_GROUP_DELETE>,
  ) {
    return this.nodeGroupService.delete(data.tenantId, data.id);
  }
}
