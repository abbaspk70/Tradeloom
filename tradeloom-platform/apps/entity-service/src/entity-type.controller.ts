import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';
import { EntityTypeService } from './entity-type.service';

@Controller()
export class EntityTypeController {
  constructor(private readonly entityTypeService: EntityTypeService) {}

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_TYPE_CREATE)
  async create(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.ENTITY_TYPE_CREATE>,
  ) {
    return this.entityTypeService.create(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_TYPE_FIND_ALL)
  async findAll(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.ENTITY_TYPE_FIND_ALL>,
  ) {
    return this.entityTypeService.findAll(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_TYPE_FIND_ONE)
  async findOne(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.ENTITY_TYPE_FIND_ONE>,
  ) {
    return this.entityTypeService.findOne(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_TYPE_UPDATE)
  async update(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.ENTITY_TYPE_UPDATE>,
  ) {
    return this.entityTypeService.update(data.tenantId, data.id, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_TYPE_REORDER)
  async reorder(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.ENTITY_TYPE_REORDER>,
  ) {
    return this.entityTypeService.reorder(data.tenantId, data.typeIds);
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_TYPE_DELETE)
  async delete(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.ENTITY_TYPE_DELETE>,
  ) {
    return this.entityTypeService.delete(data.tenantId, data.id);
  }
}
