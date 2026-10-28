import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import { EntityAttributeValueService } from './entity-attribute-value.service';

@Controller()
export class EntityAttributeValueController {
  constructor(
    private readonly entityAttributeValueService: EntityAttributeValueService,
  ) {}

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_VALUE_GET)
  async getEntityAttributes(
    @Payload() data: { tenantId: string; entityId: string },
  ) {
    return this.entityAttributeValueService.getEntityAttributes(
      data.tenantId,
      data.entityId,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_ATTRIBUTE_VALUE_SET)
  async setEntityAttributes(
    @Payload()
    data: {
      tenantId: string;
      entityId: string;
      attributeValueIds: string[];
    },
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
    data: {
      tenantId: string;
      entityId: string;
      attributeValueId: string;
    },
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
    data: {
      tenantId: string;
      entityId: string;
      attributeValueId: string;
    },
  ) {
    return this.entityAttributeValueService.removeEntityAttribute(
      data.tenantId,
      data.entityId,
      data.attributeValueId,
    );
  }
}
