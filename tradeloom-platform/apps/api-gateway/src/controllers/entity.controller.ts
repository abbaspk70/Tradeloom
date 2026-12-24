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
  BulkImportEntitiesSchema,
  CreateEntitySchema,
  EntityQuerySchema,
  MESSAGE_PATTERNS,
  ReorderEntitiesSchema,
  SERVICES,
  SetEntityVariantsSchema,
  TreeQuerySchema,
  UpdateEntitySchema,
  sendMessage,
  DeleteQuerySchema,
  DeleteUnusedStoredImagesSchema,
  UserRole,
} from '@app/shared';
import type {
  AuthenticatedUser,
  BulkImportEntitiesDto,
  CreateEntityDto,
  EntityQuery,
  ReorderEntitiesDto,
  SetEntityVariantsDto,
  TreeQuery,
  UpdateEntityDto,
  DeleteQuery,
  DeleteUnusedStoredImagesBody,
} from '@app/shared';
import { ApiTokenScopes } from '../decorators/api-token-scopes.decorator';
import { CurrentUser } from '../decorators/current-user.decorator';
import { ZodBody, ZodQuery } from '../decorators/zod.decorator';
import { Roles } from '../decorators/roles.decorator';
import { RequiresFeature } from '../decorators/requires-feature.decorator';

@RequiresFeature('catalog')
@Controller('entities')
export class EntityController {
  constructor(
    @Inject(SERVICES.ENTITY) private readonly entityClient: ClientProxy,
  ) {}

  @Post()
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(CreateEntitySchema) dto: CreateEntityDto,
  ) {
    return sendMessage(this.entityClient, MESSAGE_PATTERNS.ENTITY_CREATE, {
      tenantId: user.tenantId,
      dto,
    });
  }

  @Post('import')
  @HttpCode(HttpStatus.OK)
  async bulkImport(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(BulkImportEntitiesSchema) dto: BulkImportEntitiesDto,
  ) {
    return sendMessage(this.entityClient, MESSAGE_PATTERNS.ENTITY_BULK_IMPORT, {
      tenantId: user.tenantId,
      dto,
    });
  }

  @ApiTokenScopes('content:read')
  @Get()
  async findAll(
    @CurrentUser() user: AuthenticatedUser,
    @ZodQuery(EntityQuerySchema) query: EntityQuery,
  ) {
    return sendMessage(this.entityClient, MESSAGE_PATTERNS.ENTITY_FIND_ALL, {
      tenantId: user.tenantId,
      ...query,
    });
  }

  @ApiTokenScopes('content:read')
  @Get('tree')
  async findTree(
    @CurrentUser() user: AuthenticatedUser,
    @ZodQuery(TreeQuerySchema) query: TreeQuery,
  ) {
    return sendMessage(this.entityClient, MESSAGE_PATTERNS.ENTITY_FIND_TREE, {
      tenantId: user.tenantId,
      rootId: query.rootId,
    });
  }

  // Images in the tenant's Cloudinary folder that no record uses (before ':id')
  @Get('unused-images')
  async unusedImages(@CurrentUser() user: AuthenticatedUser) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.ENTITY_UNUSED_IMAGES,
      { tenantId: user.tenantId },
    );
  }

  @Post('unused-images/delete')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  async deleteUnusedImages(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(DeleteUnusedStoredImagesSchema) body: DeleteUnusedStoredImagesBody,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.ENTITY_DELETE_UNUSED_IMAGES,
      { tenantId: user.tenantId, publicIds: body.publicIds },
    );
  }

  @ApiTokenScopes('content:read')
  @Get(':id')
  async findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return sendMessage(this.entityClient, MESSAGE_PATTERNS.ENTITY_FIND_ONE, {
      tenantId: user.tenantId,
      id,
    });
  }

  @Put('reorder/:parentId')
  @HttpCode(HttpStatus.OK)
  async reorderWithParent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('parentId') parentId: string,
    @ZodBody(ReorderEntitiesSchema) dto: ReorderEntitiesDto,
  ) {
    return sendMessage(this.entityClient, MESSAGE_PATTERNS.ENTITY_REORDER, {
      tenantId: user.tenantId,
      parentId,
      dto,
    });
  }

  @Put('reorder')
  @HttpCode(HttpStatus.OK)
  async reorderRoot(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(ReorderEntitiesSchema) dto: ReorderEntitiesDto,
  ) {
    return sendMessage(this.entityClient, MESSAGE_PATTERNS.ENTITY_REORDER, {
      tenantId: user.tenantId,
      parentId: null,
      dto,
    });
  }

  @Put(':id')
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @ZodBody(UpdateEntitySchema) dto: UpdateEntityDto,
  ) {
    return sendMessage(this.entityClient, MESSAGE_PATTERNS.ENTITY_UPDATE, {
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
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.ENTITY_DELETE_IMPACT,
      { tenantId: user.tenantId, id },
    );
  }

  // A delete that would remove or unlink other records needs ?cascade=true (409 otherwise)
  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  async delete(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @ZodQuery(DeleteQuerySchema) query: DeleteQuery,
  ) {
    return sendMessage(this.entityClient, MESSAGE_PATTERNS.ENTITY_DELETE, {
      tenantId: user.tenantId,
      id,
      cascade: query.cascade ?? false,
    });
  }

  @Put(':id/variants')
  async setVariants(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @ZodBody(SetEntityVariantsSchema) dto: SetEntityVariantsDto,
  ) {
    return sendMessage(
      this.entityClient,
      MESSAGE_PATTERNS.ENTITY_SET_VARIANTS,
      {
        tenantId: user.tenantId,
        entityId: id,
        variantIds: dto.variantIds,
      },
    );
  }
}
