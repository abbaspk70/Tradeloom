import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';
import { EntityAttributeService } from './entity-attribute.service';
import { EntityAttributeImportService } from './entity-attribute-import.service';

@Controller()
export class EntityAttributeController {
  constructor(
    private readonly entityAttributeService: EntityAttributeService,
    private readonly attributeImport: EntityAttributeImportService,
  ) {}

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_IMPORT)
  async importAttributes(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_IMPORT>,
  ) {
    return this.attributeImport.import(data.tenantId, data.dto);
  }

  // ==================== EntityAttribute Handlers ====================

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_CREATE)
  async createAttribute(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_CREATE>,
  ) {
    return this.entityAttributeService.createAttribute(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_FIND_ALL)
  async findAllAttributes(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_FIND_ALL>,
  ) {
    return this.entityAttributeService.findAllAttributes(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_FIND_ONE)
  async findOneAttribute(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_FIND_ONE>,
  ) {
    return this.entityAttributeService.findOneAttribute(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_UPDATE)
  async updateAttribute(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_UPDATE>,
  ) {
    return this.entityAttributeService.updateAttribute(
      data.tenantId,
      data.id,
      data.dto,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_REORDER)
  async reorderAttributes(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_REORDER>,
  ) {
    return this.entityAttributeService.reorderAttributes(
      data.tenantId,
      data.attributeIds,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_DELETE)
  async deleteAttribute(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_DELETE>,
  ) {
    return this.entityAttributeService.deleteAttribute(data.tenantId, data.id);
  }

  // ==================== AttributeValue Handlers ====================

  @MessagePattern(MESSAGE_PATTERNS.ATTRIBUTE_VALUE_CREATE)
  async createValue(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.ATTRIBUTE_VALUE_CREATE>,
  ) {
    return this.entityAttributeService.createValue(
      data.tenantId,
      data.attributeId,
      data.dto,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.ATTRIBUTE_VALUE_FIND_ALL)
  async findAllValues(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.ATTRIBUTE_VALUE_FIND_ALL>,
  ) {
    return this.entityAttributeService.findAllValues(
      data.tenantId,
      data.attributeId,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.ATTRIBUTE_VALUE_FIND_ONE)
  async findOneValue(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.ATTRIBUTE_VALUE_FIND_ONE>,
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
    data: MessagePayload<typeof MESSAGE_PATTERNS.ATTRIBUTE_VALUE_UPDATE>,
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
    data: MessagePayload<typeof MESSAGE_PATTERNS.ATTRIBUTE_VALUE_REORDER>,
  ) {
    return this.entityAttributeService.reorderValues(
      data.tenantId,
      data.attributeId,
      data.valueIds,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.ATTRIBUTE_VALUE_DELETE)
  async deleteValue(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.ATTRIBUTE_VALUE_DELETE>,
  ) {
    return this.entityAttributeService.deleteValue(
      data.tenantId,
      data.attributeId,
      data.id,
    );
  }
}
