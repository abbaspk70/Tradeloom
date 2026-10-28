import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  MESSAGE_PATTERNS,
} from '@app/shared';
import type {
  CreateEntityTypeDto,
  UpdateEntityTypeDto,
} from '@app/shared';
import { EntityTypeService } from './entity-type.service';

@Controller()
export class EntityTypeController {
  constructor(private readonly entityTypeService: EntityTypeService) {}

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_TYPE_CREATE)
  async create(
    @Payload() data: { tenantId: string; dto: CreateEntityTypeDto },
  ) {
    return this.entityTypeService.create(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_TYPE_FIND_ALL)
  async findAll(@Payload() data: { tenantId: string }) {
    return this.entityTypeService.findAll(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_TYPE_FIND_ONE)
  async findOne(@Payload() data: { tenantId: string; id: string }) {
    return this.entityTypeService.findOne(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_TYPE_UPDATE)
  async update(
    @Payload() data: { tenantId: string; id: string; dto: UpdateEntityTypeDto },
  ) {
    return this.entityTypeService.update(data.tenantId, data.id, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_TYPE_REORDER)
  async reorder(
    @Payload() data: { tenantId: string; typeIds: string[] },
  ) {
    return this.entityTypeService.reorder(data.tenantId, data.typeIds);
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_TYPE_DELETE)
  async delete(@Payload() data: { tenantId: string; id: string }) {
    return this.entityTypeService.delete(data.tenantId, data.id);
  }
}

