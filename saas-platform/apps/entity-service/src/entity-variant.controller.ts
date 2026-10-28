import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import type {
  CreateEntityVariantDto,
  ReorderEntityVariantsDto,
  UpdateEntityVariantDto,
} from '@app/shared';
import { EntityVariantService } from './entity-variant.service';

@Controller()
export class EntityVariantController {
  constructor(private readonly entityVariantService: EntityVariantService) {}

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_VARIANT_CREATE)
  async create(
    @Payload() data: { tenantId: string; dto: CreateEntityVariantDto },
  ) {
    return this.entityVariantService.create(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_VARIANT_FIND_ALL)
  async findAll(@Payload() data: { tenantId: string }) {
    return this.entityVariantService.findAll(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_VARIANT_FIND_ONE)
  async findOne(@Payload() data: { tenantId: string; id: string }) {
    return this.entityVariantService.findOne(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_VARIANT_UPDATE)
  async update(
    @Payload()
    data: {
      tenantId: string;
      id: string;
      dto: UpdateEntityVariantDto;
    },
  ) {
    return this.entityVariantService.update(data.tenantId, data.id, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_VARIANT_REORDER)
  async reorder(
    @Payload() data: { tenantId: string; dto: ReorderEntityVariantsDto },
  ) {
    return this.entityVariantService.reorder(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_VARIANT_DELETE)
  async delete(@Payload() data: { tenantId: string; id: string }) {
    return this.entityVariantService.delete(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_VARIANT_LINK_ENTITY)
  async linkEntity(
    @Payload()
    data: {
      tenantId: string;
      entityId: string;
      entityVariantId: string;
    },
  ) {
    return this.entityVariantService.linkEntity(
      data.tenantId,
      data.entityId,
      data.entityVariantId,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_VARIANT_UNLINK_ENTITY)
  async unlinkEntity(
    @Payload()
    data: {
      tenantId: string;
      entityId: string;
      entityVariantId: string;
    },
  ) {
    return this.entityVariantService.unlinkEntity(
      data.tenantId,
      data.entityId,
      data.entityVariantId,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_VARIANT_GET_ENTITIES)
  async getEntitiesForVariant(
    @Payload() data: { tenantId: string; entityVariantId: string },
  ) {
    return this.entityVariantService.getEntitiesForVariant(
      data.tenantId,
      data.entityVariantId,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_GET_VARIANTS)
  async getVariantsForEntity(
    @Payload() data: { tenantId: string; entityId: string },
  ) {
    return this.entityVariantService.getVariantsForEntity(
      data.tenantId,
      data.entityId,
    );
  }
}
