import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { NodeGroupService } from './node-group.service';
import { MESSAGE_PATTERNS } from '@app/shared';
import type {
  CreateNodeGroupDto,
  ReorderNodeGroupsDto,
  UpdateNodeGroupDto,
} from '@app/shared';

@Controller()
export class NodeGroupController {
  constructor(private readonly nodeGroupService: NodeGroupService) {}

  @MessagePattern(MESSAGE_PATTERNS.NODE_GROUP_CREATE)
  create(@Payload() data: { tenantId: string; dto: CreateNodeGroupDto }) {
    return this.nodeGroupService.create(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.NODE_GROUP_FIND_ALL)
  findAll(@Payload() data: { tenantId: string }) {
    return this.nodeGroupService.findAll(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.NODE_GROUP_FIND_ONE)
  findOne(@Payload() data: { tenantId: string; id: string }) {
    return this.nodeGroupService.findOne(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.NODE_GROUP_UPDATE)
  update(
    @Payload() data: { tenantId: string; id: string; dto: UpdateNodeGroupDto },
  ) {
    return this.nodeGroupService.update(data.tenantId, data.id, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.NODE_GROUP_REORDER)
  reorder(@Payload() data: { tenantId: string; dto: ReorderNodeGroupsDto }) {
    return this.nodeGroupService.reorder(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.NODE_GROUP_DELETE)
  delete(@Payload() data: { tenantId: string; id: string }) {
    return this.nodeGroupService.delete(data.tenantId, data.id);
  }
}
