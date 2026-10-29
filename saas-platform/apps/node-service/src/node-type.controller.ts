import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';
import { NodeTypeService } from './node-type.service';

@Controller()
export class NodeTypeController {
  constructor(private readonly nodeTypeService: NodeTypeService) {}

  @MessagePattern(MESSAGE_PATTERNS.NODE_TYPE_CREATE)
  async create(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.NODE_TYPE_CREATE>,
  ) {
    return this.nodeTypeService.create(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.NODE_TYPE_FIND_ALL)
  async findAll(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.NODE_TYPE_FIND_ALL>,
  ) {
    return this.nodeTypeService.findAll(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.NODE_TYPE_FIND_ONE)
  async findOne(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.NODE_TYPE_FIND_ONE>,
  ) {
    return this.nodeTypeService.findOne(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.NODE_TYPE_UPDATE)
  async update(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.NODE_TYPE_UPDATE>,
  ) {
    return this.nodeTypeService.update(data.tenantId, data.id, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.NODE_TYPE_REORDER)
  async reorder(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.NODE_TYPE_REORDER>,
  ) {
    return this.nodeTypeService.reorder(data.tenantId, data.typeIds);
  }

  @MessagePattern(MESSAGE_PATTERNS.NODE_TYPE_DELETE)
  async delete(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.NODE_TYPE_DELETE>,
  ) {
    return this.nodeTypeService.delete(data.tenantId, data.id);
  }
}
