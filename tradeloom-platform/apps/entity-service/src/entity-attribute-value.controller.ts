import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import { EntityAttributeValueService } from './entity-attribute-value.service';
import type { MessagePayload } from '@app/shared';

@Controller()
export class EntityAttributeValueController {
  constructor(
    private readonly entityAttributeValueService: EntityAttributeValueService,
  ) {}

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_VALUE_GET)
  async getEntityAttributes(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_VALUE_GET>,
  ) {
    return this.entityAttributeValueService.getEntityAttributes(
      data.tenantId,
      data.entityId,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_VALUE_FIND_FOR_ENTITIES)
  async findForEntities(
    @Payload()
    data: MessagePayload<
      typeof MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_VALUE_FIND_FOR_ENTITIES
    >,
  ) {
    return this.entityAttributeValueService.findForEntities(
      data.tenantId,
      data.entityIds,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_VALUE_SET)
  async setEntityAttributes(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_VALUE_SET>,
  ) {
    return this.entityAttributeValueService.setEntityAttributes(
      data.tenantId,
      data.entityId,
      data.attributeValueIds,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_VALUE_ADD)
  async addEntityAttribute(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_VALUE_ADD>,
  ) {
    return this.entityAttributeValueService.addEntityAttribute(
      data.tenantId,
      data.entityId,
      data.attributeValueId,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_VALUE_REMOVE)
  async removeEntityAttribute(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_VALUE_REMOVE>,
  ) {
    return this.entityAttributeValueService.removeEntityAttribute(
      data.tenantId,
      data.entityId,
      data.attributeValueId,
    );
  }
}
