import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  Inject,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';

import {
  BulkImportNodesSchema,
  CreateNodeSchema,
  MESSAGE_PATTERNS,
  ReorderNodesSchema,
  SERVICES,
  TreeQuerySchema,
  UpdateNodeSchema,
  sendMessage,
  DeleteQuerySchema,
} from '@app/shared';
import type {
  AuthenticatedUser,
  BulkImportNodesDto,
  CreateNodeDto,
  ReorderNodesDto,
  TreeQuery,
  UpdateNodeDto,
  DeleteQuery,
} from '@app/shared';
import { CurrentUser } from '../decorators/current-user.decorator';
import { ZodBody, ZodQuery } from '../decorators/zod.decorator';

@Controller('nodes')
export class NodeController {
  constructor(
    @Inject(SERVICES.NODE) private readonly nodeClient: ClientProxy,
  ) {}

  @Post()
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(CreateNodeSchema) dto: CreateNodeDto,
  ) {
    return sendMessage(this.nodeClient, MESSAGE_PATTERNS.NODE_CREATE, {
      tenantId: user.tenantId,
      dto,
    });
  }

  @Post('import')
  @HttpCode(HttpStatus.OK)
  async bulkImport(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(BulkImportNodesSchema) dto: BulkImportNodesDto,
  ) {
    return sendMessage(this.nodeClient, MESSAGE_PATTERNS.NODE_BULK_IMPORT, {
      tenantId: user.tenantId,
      dto,
    });
  }

  @Get()
  async findAll(@CurrentUser() user: AuthenticatedUser) {
    return sendMessage(this.nodeClient, MESSAGE_PATTERNS.NODE_FIND_ALL, {
      tenantId: user.tenantId,
    });
  }

  @Get('tree')
  async findTree(
    @CurrentUser() user: AuthenticatedUser,
    @ZodQuery(TreeQuerySchema) query: TreeQuery,
  ) {
    return sendMessage(this.nodeClient, MESSAGE_PATTERNS.NODE_FIND_TREE, {
      tenantId: user.tenantId,
      rootId: query.rootId,
    });
  }

  @Get('children')
  async findRootChildren(@CurrentUser() user: AuthenticatedUser) {
    return sendMessage(this.nodeClient, MESSAGE_PATTERNS.NODE_FIND_CHILDREN, {
      tenantId: user.tenantId,
      parentId: null,
    });
  }

  @Get('children/:parentId')
  async findChildren(
    @CurrentUser() user: AuthenticatedUser,
    @Param('parentId') parentId: string,
  ) {
    return sendMessage(this.nodeClient, MESSAGE_PATTERNS.NODE_FIND_CHILDREN, {
      tenantId: user.tenantId,
      parentId,
    });
  }

  @Get('by-entity/:entityId')
  async findByEntity(
    @CurrentUser() user: AuthenticatedUser,
    @Param('entityId') entityId: string,
  ) {
    return sendMessage(this.nodeClient, MESSAGE_PATTERNS.NODE_FIND_BY_ENTITY, {
      tenantId: user.tenantId,
      entityId,
    });
  }

  @Get('by-node-group/:nodeGroupId')
  async findByNodeGroup(
    @CurrentUser() user: AuthenticatedUser,
    @Param('nodeGroupId') nodeGroupId: string,
  ) {
    return sendMessage(
      this.nodeClient,
      MESSAGE_PATTERNS.NODE_FIND_BY_NODE_GROUP,
      {
        tenantId: user.tenantId,
        nodeGroupId,
      },
    );
  }

  @Get('related/:nodeId')
  async findRelated(
    @CurrentUser() user: AuthenticatedUser,
    @Param('nodeId') nodeId: string,
  ) {
    return sendMessage(this.nodeClient, MESSAGE_PATTERNS.NODE_FIND_RELATED, {
      tenantId: user.tenantId,
      nodeId,
    });
  }

  @Get('slug/:slug')
  async findBySlug(
    @CurrentUser() user: AuthenticatedUser,
    @Param('slug') slug: string,
  ) {
    return sendMessage(this.nodeClient, MESSAGE_PATTERNS.NODE_FIND_BY_SLUG, {
      tenantId: user.tenantId,
      slug,
    });
  }

  @Get(':id')
  async findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return sendMessage(this.nodeClient, MESSAGE_PATTERNS.NODE_FIND_ONE, {
      tenantId: user.tenantId,
      id,
    });
  }

  @Put('reorder/:parentId')
  @HttpCode(HttpStatus.OK)
  async reorderWithParent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('parentId') parentId: string,
    @ZodBody(ReorderNodesSchema) dto: ReorderNodesDto,
  ) {
    return sendMessage(this.nodeClient, MESSAGE_PATTERNS.NODE_REORDER, {
      tenantId: user.tenantId,
      parentId,
      dto,
    });
  }

  @Put('reorder')
  @HttpCode(HttpStatus.OK)
  async reorderRoot(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(ReorderNodesSchema) dto: ReorderNodesDto,
  ) {
    return sendMessage(this.nodeClient, MESSAGE_PATTERNS.NODE_REORDER, {
      tenantId: user.tenantId,
      parentId: null,
      dto,
    });
  }

  @Put(':id')
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @ZodBody(UpdateNodeSchema) dto: UpdateNodeDto,
  ) {
    return sendMessage(this.nodeClient, MESSAGE_PATTERNS.NODE_UPDATE, {
      tenantId: user.tenantId,
      id,
      dto,
    });
  }

  // What the delete would also remove or unlink, for the confirm dialog
  @Get(':id/delete-impact')
  async deleteImpact(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return sendMessage(this.nodeClient, MESSAGE_PATTERNS.NODE_DELETE_IMPACT, {
      tenantId: user.tenantId,
      id,
    });
  }

  // A delete that would remove or unlink other records needs ?cascade=true (409 otherwise)
  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  async delete(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @ZodQuery(DeleteQuerySchema) query: DeleteQuery,
  ) {
    return sendMessage(this.nodeClient, MESSAGE_PATTERNS.NODE_DELETE, {
      tenantId: user.tenantId,
      id,
      cascade: query.cascade ?? false,
    });
  }
}
