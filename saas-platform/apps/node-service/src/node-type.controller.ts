import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  MESSAGE_PATTERNS,
} from '@app/shared';
import type {
  CreateNodeTypeDto,
  UpdateNodeTypeDto,
} from '@app/shared';
import { NodeTypeService } from './node-type.service';

@Controller()
export class NodeTypeController {
  constructor(private readonly nodeTypeService: NodeTypeService) {}

  @MessagePattern(MESSAGE_PATTERNS.NODE_TYPE_CREATE)
  async create(
    @Payload() data: { tenantId: string; dto: CreateNodeTypeDto },
  ) {
    return this.nodeTypeService.create(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.NODE_TYPE_FIND_ALL)
  async findAll(@Payload() data: { tenantId: string }) {
    return this.nodeTypeService.findAll(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.NODE_TYPE_FIND_ONE)
  async findOne(@Payload() data: { tenantId: string; id: string }) {
    return this.nodeTypeService.findOne(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.NODE_TYPE_UPDATE)
  async update(
    @Payload() data: { tenantId: string; id: string; dto: UpdateNodeTypeDto },
  ) {
    return this.nodeTypeService.update(data.tenantId, data.id, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.NODE_TYPE_REORDER)
  async reorder(
    @Payload() data: { tenantId: string; typeIds: string[] },
  ) {
    return this.nodeTypeService.reorder(data.tenantId, data.typeIds);
  }

  @MessagePattern(MESSAGE_PATTERNS.NODE_TYPE_DELETE)
  async delete(@Payload() data: { tenantId: string; id: string }) {
    return this.nodeTypeService.delete(data.tenantId, data.id);
  }
}

