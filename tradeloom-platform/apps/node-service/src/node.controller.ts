import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { NodeService } from './node.service';
import { NodeImportService } from './node-import.service';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';

@Controller()
export class NodeController {
  constructor(
    private readonly nodeService: NodeService,
    private readonly nodeImportService: NodeImportService,
  ) {}

  @MessagePattern(MESSAGE_PATTERNS.NODE_CREATE)
  create(@Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.NODE_CREATE>) {
    return this.nodeService.create(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.NODE_FIND_ALL)
  findAll(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.NODE_FIND_ALL>,
  ) {
    return this.nodeService.findAll(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.NODE_FIND_ONE)
  findOne(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.NODE_FIND_ONE>,
  ) {
    return this.nodeService.findOne(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.NODE_FIND_BY_SLUG)
  findBySlug(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.NODE_FIND_BY_SLUG>,
  ) {
    return this.nodeService.findBySlug(data.tenantId, data.slug);
  }

  @MessagePattern(MESSAGE_PATTERNS.NODE_FIND_CHILDREN)
  findChildren(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.NODE_FIND_CHILDREN>,
  ) {
    return this.nodeService.findChildren(data.tenantId, data.parentId);
  }

  @MessagePattern(MESSAGE_PATTERNS.NODE_FIND_TREE)
  findTree(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.NODE_FIND_TREE>,
  ) {
    return this.nodeService.findTree(data.tenantId, data.rootId);
  }

  @MessagePattern(MESSAGE_PATTERNS.NODE_FIND_BY_ENTITY)
  findByEntity(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.NODE_FIND_BY_ENTITY>,
  ) {
    return this.nodeService.findByEntity(data.tenantId, data.entityId);
  }

  @MessagePattern(MESSAGE_PATTERNS.NODE_FIND_BY_NODE_GROUP)
  findByNodeGroup(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.NODE_FIND_BY_NODE_GROUP>,
  ) {
    return this.nodeService.findByNodeGroup(data.tenantId, data.nodeGroupId);
  }

  @MessagePattern(MESSAGE_PATTERNS.NODE_FIND_RELATED)
  findRelated(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.NODE_FIND_RELATED>,
  ) {
    return this.nodeService.findRelated(data.tenantId, data.nodeId);
  }

  @MessagePattern(MESSAGE_PATTERNS.NODE_UPDATE)
  update(@Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.NODE_UPDATE>) {
    return this.nodeService.update(data.tenantId, data.id, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.NODE_REORDER)
  reorder(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.NODE_REORDER>,
  ) {
    return this.nodeService.reorder(data.tenantId, data.parentId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.NODE_DELETE)
  delete(@Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.NODE_DELETE>) {
    return this.nodeService.delete(data.tenantId, data.id, data.cascade);
  }

  @MessagePattern(MESSAGE_PATTERNS.NODE_DELETE_IMPACT)
  deleteImpact(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.NODE_DELETE_IMPACT>,
  ) {
    return this.nodeService.deleteImpact(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.NODE_BULK_IMPORT)
  bulkImport(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.NODE_BULK_IMPORT>,
  ) {
    return this.nodeImportService.bulkImport(data.tenantId, data.dto);
  }

  /**
   * Update node image (used by async image upload queue)
   */
  @MessagePattern(MESSAGE_PATTERNS.NODE_UPDATE_IMAGE)
  updateImage(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.NODE_UPDATE_IMAGE>,
  ) {
    return this.nodeService.updateImage(data.tenantId, data.id, data.image);
  }
}
