import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { EntityService } from './entity.service';
import { EntityImportService } from './entity-import.service';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';

@Controller()
export class EntityController {
  constructor(
    private readonly entityService: EntityService,
    private readonly entityImportService: EntityImportService,
  ) {}

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_CREATE)
  create(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.ENTITY_CREATE>,
  ) {
    return this.entityService.create(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_FIND_ALL)
  findAll(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.ENTITY_FIND_ALL>,
  ) {
    const { tenantId, ...query } = data;
    return this.entityService.findPage(tenantId, query);
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_FIND_ONE)
  findOne(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.ENTITY_FIND_ONE>,
  ) {
    return this.entityService.findOne(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_FIND_BY_SLUG)
  findBySlug(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.ENTITY_FIND_BY_SLUG>,
  ) {
    return this.entityService.findBySlug(data.tenantId, data.slug);
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_FIND_CHILDREN)
  findChildren(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.ENTITY_FIND_CHILDREN>,
  ) {
    return this.entityService.findChildren(data.tenantId, data.parentId);
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_FIND_TREE)
  findTree(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.ENTITY_FIND_TREE>,
  ) {
    return this.entityService.findTree(data.tenantId, data.rootId);
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_UPDATE)
  update(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.ENTITY_UPDATE>,
  ) {
    return this.entityService.update(data.tenantId, data.id, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_REORDER)
  reorder(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.ENTITY_REORDER>,
  ) {
    return this.entityService.reorder(data.tenantId, data.parentId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_DELETE)
  delete(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.ENTITY_DELETE>,
  ) {
    return this.entityService.delete(data.tenantId, data.id, data.cascade);
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_DELETE_IMPACT)
  deleteImpact(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.ENTITY_DELETE_IMPACT>,
  ) {
    return this.entityService.deleteImpact(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_BULK_IMPORT)
  bulkImport(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.ENTITY_BULK_IMPORT>,
  ) {
    return this.entityImportService.bulkImport(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.ENTITY_SET_VARIANTS)
  setVariants(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.ENTITY_SET_VARIANTS>,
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
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.ENTITY_UPDATE_IMAGE>,
  ) {
    return this.entityService.updateImage(data.tenantId, data.id, data.image);
  }
}
