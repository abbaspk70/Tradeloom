import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { EntityService } from './entity.service';
import { MESSAGE_PATTERNS } from '@app/shared';
import type {
  BulkImportEntitiesDto,
  CreateEntityDto,
  ReorderEntitiesDto,
  UpdateEntityDto,
} from '@app/shared';

@Controller()
export class EntityController {
  constructor(private readonly entityService: EntityService) {}

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_CREATE)
  create(@Payload() data: { tenantId: string; dto: CreateEntityDto }) {
    return this.entityService.create(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_FIND_ALL)
  findAll(@Payload() data: { tenantId: string }) {
    return this.entityService.findAll(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_FIND_ONE)
  findOne(@Payload() data: { tenantId: string; id: string }) {
    return this.entityService.findOne(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_FIND_BY_SLUG)
  findBySlug(@Payload() data: { tenantId: string; slug: string }) {
    return this.entityService.findBySlug(data.tenantId, data.slug);
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_FIND_CHILDREN)
  findChildren(@Payload() data: { tenantId: string; parentId: string | null }) {
    return this.entityService.findChildren(data.tenantId, data.parentId);
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_FIND_TREE)
  findTree(@Payload() data: { tenantId: string; rootId?: string }) {
    return this.entityService.findTree(data.tenantId, data.rootId);
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_UPDATE)
  update(
    @Payload() data: { tenantId: string; id: string; dto: UpdateEntityDto },
  ) {
    return this.entityService.update(data.tenantId, data.id, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_REORDER)
  reorder(
    @Payload()
    data: {
      tenantId: string;
      parentId: string | null;
      dto: ReorderEntitiesDto;
    },
  ) {
    return this.entityService.reorder(data.tenantId, data.parentId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_DELETE)
  delete(@Payload() data: { tenantId: string; id: string }) {
    return this.entityService.delete(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_BULK_IMPORT)
  bulkImport(
    @Payload() data: { tenantId: string; dto: BulkImportEntitiesDto },
  ) {
    return this.entityService.bulkImport(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_SET_VARIANTS)
  setVariants(
    @Payload()
    data: {
      tenantId: string;
      entityId: string;
      variantIds: string[];
    },
  ) {
    return this.entityService.setVariants(
      data.tenantId,
      data.entityId,
      data.variantIds,
    );
  }

  /**
   * Update entity image (used by async image upload queue)
   */
  @MessagePattern(MESSAGE_PATTERNS.ENTITY_UPDATE_IMAGE)
  updateImage(
    @Payload() data: { tenantId: string; id: string; image: string },
  ) {
    return this.entityService.updateImage(data.tenantId, data.id, data.image);
  }
}
