import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { NodeService } from './node.service';
import { MESSAGE_PATTERNS } from '@app/shared';
import type {
  BulkImportNodesDto,
  CreateNodeDto,
  ReorderNodesDto,
  UpdateNodeDto,
} from '@app/shared';

@Controller()
export class NodeController {
  constructor(private readonly nodeService: NodeService) {}

  @MessagePattern(MESSAGE_PATTERNS.NODE_CREATE)
  create(@Payload() data: { tenantId: string; dto: CreateNodeDto }) {
    return this.nodeService.create(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.NODE_FIND_ALL)
  findAll(@Payload() data: { tenantId: string }) {
    return this.nodeService.findAll(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.NODE_FIND_ONE)
  findOne(@Payload() data: { tenantId: string; id: string }) {
    return this.nodeService.findOne(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.NODE_FIND_BY_SLUG)
  findBySlug(@Payload() data: { tenantId: string; slug: string }) {
    return this.nodeService.findBySlug(data.tenantId, data.slug);
  }

  @MessagePattern(MESSAGE_PATTERNS.NODE_FIND_CHILDREN)
  findChildren(@Payload() data: { tenantId: string; parentId: string | null }) {
    return this.nodeService.findChildren(data.tenantId, data.parentId);
  }

  @MessagePattern(MESSAGE_PATTERNS.NODE_FIND_TREE)
  findTree(@Payload() data: { tenantId: string; rootId?: string }) {
    return this.nodeService.findTree(data.tenantId, data.rootId);
  }

  @MessagePattern(MESSAGE_PATTERNS.NODE_FIND_BY_ENTITY)
  findByEntity(@Payload() data: { tenantId: string; entityId: string }) {
    return this.nodeService.findByEntity(data.tenantId, data.entityId);
  }

  @MessagePattern(MESSAGE_PATTERNS.NODE_FIND_BY_NODE_GROUP)
  findByNodeGroup(@Payload() data: { tenantId: string; nodeGroupId: string }) {
    return this.nodeService.findByNodeGroup(data.tenantId, data.nodeGroupId);
  }

  @MessagePattern(MESSAGE_PATTERNS.NODE_FIND_RELATED)
  findRelated(@Payload() data: { tenantId: string; nodeId: string }) {
    return this.nodeService.findRelated(data.tenantId, data.nodeId);
  }

  @MessagePattern(MESSAGE_PATTERNS.NODE_UPDATE)
  update(
    @Payload() data: { tenantId: string; id: string; dto: UpdateNodeDto },
  ) {
    return this.nodeService.update(data.tenantId, data.id, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.NODE_REORDER)
  reorder(
    @Payload()
    data: {
      tenantId: string;
      parentId: string | null;
      dto: ReorderNodesDto;
    },
  ) {
    return this.nodeService.reorder(data.tenantId, data.parentId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.NODE_DELETE)
  delete(@Payload() data: { tenantId: string; id: string }) {
    return this.nodeService.delete(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.NODE_BULK_IMPORT)
  bulkImport(@Payload() data: { tenantId: string; dto: BulkImportNodesDto }) {
    return this.nodeService.bulkImport(data.tenantId, data.dto);
  }

  /**
   * Update node image (used by async image upload queue)
   */
  @MessagePattern(MESSAGE_PATTERNS.NODE_UPDATE_IMAGE)
  updateImage(
    @Payload() data: { tenantId: string; id: string; image: string },
  ) {
    return this.nodeService.updateImage(data.tenantId, data.id, data.image);
  }
}
