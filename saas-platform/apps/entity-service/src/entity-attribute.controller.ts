import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import type {
  CreateAttributeValueDto,
  CreateEntityAttributeDto,
  UpdateAttributeValueDto,
  UpdateEntityAttributeDto,
} from '@app/shared';
import { EntityAttributeService } from './entity-attribute.service';

@Controller()
export class EntityAttributeController {
  constructor(
    private readonly entityAttributeService: EntityAttributeService,
  ) {}

  // ==================== EntityAttribute Handlers ====================

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_CREATE)
  async createAttribute(
    @Payload() data: { tenantId: string; dto: CreateEntityAttributeDto },
  ) {
    return this.entityAttributeService.createAttribute(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_FIND_ALL)
  async findAllAttributes(@Payload() data: { tenantId: string }) {
    return this.entityAttributeService.findAllAttributes(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_FIND_ONE)
  async findOneAttribute(@Payload() data: { tenantId: string; id: string }) {
    return this.entityAttributeService.findOneAttribute(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_UPDATE)
  async updateAttribute(
    @Payload()
    data: {
      tenantId: string;
      id: string;
      dto: UpdateEntityAttributeDto;
    },
  ) {
    return this.entityAttributeService.updateAttribute(
      data.tenantId,
      data.id,
      data.dto,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_REORDER)
  async reorderAttributes(
    @Payload() data: { tenantId: string; attributeIds: string[] },
  ) {
    return this.entityAttributeService.reorderAttributes(
      data.tenantId,
      data.attributeIds,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_DELETE)
  async deleteAttribute(@Payload() data: { tenantId: string; id: string }) {
    return this.entityAttributeService.deleteAttribute(data.tenantId, data.id);
  }

  // ==================== AttributeValue Handlers ====================

  @MessagePattern(MESSAGE_PATTERNS.ATTRIBUTE_VALUE_CREATE)
  async createValue(
    @Payload()
    data: {
      tenantId: string;
      attributeId: string;
      dto: CreateAttributeValueDto;
    },
  ) {
    return this.entityAttributeService.createValue(
      data.tenantId,
      data.attributeId,
      data.dto,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.ATTRIBUTE_VALUE_FIND_ALL)
  async findAllValues(
    @Payload() data: { tenantId: string; attributeId: string },
  ) {
    return this.entityAttributeService.findAllValues(
      data.tenantId,
      data.attributeId,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.ATTRIBUTE_VALUE_FIND_ONE)
  async findOneValue(
    @Payload() data: { tenantId: string; attributeId: string; id: string },
  ) {
    return this.entityAttributeService.findOneValue(
      data.tenantId,
      data.attributeId,
      data.id,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.ATTRIBUTE_VALUE_UPDATE)
  async updateValue(
    @Payload()
    data: {
      tenantId: string;
      attributeId: string;
      id: string;
      dto: UpdateAttributeValueDto;
    },
  ) {
    return this.entityAttributeService.updateValue(
      data.tenantId,
      data.attributeId,
      data.id,
      data.dto,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.ATTRIBUTE_VALUE_REORDER)
  async reorderValues(
    @Payload()
    data: {
      tenantId: string;
      attributeId: string;
      valueIds: string[];
    },
  ) {
    return this.entityAttributeService.reorderValues(
      data.tenantId,
      data.attributeId,
      data.valueIds,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.ATTRIBUTE_VALUE_DELETE)
  async deleteValue(
    @Payload() data: { tenantId: string; attributeId: string; id: string },
  ) {
    return this.entityAttributeService.deleteValue(
      data.tenantId,
      data.attributeId,
      data.id,
    );
  }
}
