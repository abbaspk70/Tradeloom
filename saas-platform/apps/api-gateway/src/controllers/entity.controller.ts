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
import { firstValueFrom } from 'rxjs';
import {
  BulkImportEntitiesSchema,
  CreateEntitySchema,
  MESSAGE_PATTERNS,
  ReorderEntitiesSchema,
  SERVICES,
  SetEntityVariantsSchema,
  TreeQuerySchema,
  UpdateEntitySchema,
} from '@app/shared';
import type {
  AuthenticatedUser,
  BulkImportEntitiesDto,
  CreateEntityDto,
  ReorderEntitiesDto,
  SetEntityVariantsDto,
  TreeQuery,
  UpdateEntityDto,
} from '@app/shared';
import { CurrentUser } from '../decorators/current-user.decorator';
import { ZodBody, ZodQuery } from '../decorators/zod.decorator';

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
    return firstValueFrom(
      this.entityClient.send(MESSAGE_PATTERNS.ENTITY_CREATE, {
        tenantId: user.tenantId,
        dto,
      }),
    );
  }

  @Post('import')
  @HttpCode(HttpStatus.OK)
  async bulkImport(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(BulkImportEntitiesSchema) dto: BulkImportEntitiesDto,
  ) {
    return firstValueFrom(
      this.entityClient.send(MESSAGE_PATTERNS.ENTITY_BULK_IMPORT, {
        tenantId: user.tenantId,
        dto,
      }),
    );
  }

  @Get()
  async findAll(@CurrentUser() user: AuthenticatedUser) {
    return firstValueFrom(
      this.entityClient.send(MESSAGE_PATTERNS.ENTITY_FIND_ALL, {
        tenantId: user.tenantId,
      }),
    );
  }

  @Get('tree')
  async findTree(
    @CurrentUser() user: AuthenticatedUser,
    @ZodQuery(TreeQuerySchema) query: TreeQuery,
  ) {
    return firstValueFrom(
      this.entityClient.send(MESSAGE_PATTERNS.ENTITY_FIND_TREE, {
        tenantId: user.tenantId,
        rootId: query.rootId,
      }),
    );
  }

  @Get('children')
  async findRootChildren(@CurrentUser() user: AuthenticatedUser) {
    return firstValueFrom(
      this.entityClient.send(MESSAGE_PATTERNS.ENTITY_FIND_CHILDREN, {
        tenantId: user.tenantId,
        parentId: null,
      }),
    );
  }

  @Get('children/:parentId')
  async findChildren(
    @CurrentUser() user: AuthenticatedUser,
    @Param('parentId') parentId: string,
  ) {
    return firstValueFrom(
      this.entityClient.send(MESSAGE_PATTERNS.ENTITY_FIND_CHILDREN, {
        tenantId: user.tenantId,
        parentId,
      }),
    );
  }

  @Get('slug/:slug')
  async findBySlug(
    @CurrentUser() user: AuthenticatedUser,
    @Param('slug') slug: string,
  ) {
    return firstValueFrom(
      this.entityClient.send(MESSAGE_PATTERNS.ENTITY_FIND_BY_SLUG, {
        tenantId: user.tenantId,
        slug,
      }),
    );
  }

  @Get(':id')
  async findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return firstValueFrom(
      this.entityClient.send(MESSAGE_PATTERNS.ENTITY_FIND_ONE, {
        tenantId: user.tenantId,
        id,
      }),
    );
  }

  @Put('reorder/:parentId')
  @HttpCode(HttpStatus.OK)
  async reorderWithParent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('parentId') parentId: string,
    @ZodBody(ReorderEntitiesSchema) dto: ReorderEntitiesDto,
  ) {
    return firstValueFrom(
      this.entityClient.send(MESSAGE_PATTERNS.ENTITY_REORDER, {
        tenantId: user.tenantId,
        parentId,
        dto,
      }),
    );
  }

  @Put('reorder')
  @HttpCode(HttpStatus.OK)
  async reorderRoot(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(ReorderEntitiesSchema) dto: ReorderEntitiesDto,
  ) {
    return firstValueFrom(
      this.entityClient.send(MESSAGE_PATTERNS.ENTITY_REORDER, {
        tenantId: user.tenantId,
        parentId: null,
        dto,
      }),
    );
  }

  @Put(':id')
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @ZodBody(UpdateEntitySchema) dto: UpdateEntityDto,
  ) {
    return firstValueFrom(
      this.entityClient.send(MESSAGE_PATTERNS.ENTITY_UPDATE, {
        tenantId: user.tenantId,
        id,
        dto,
      }),
    );
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  async delete(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return firstValueFrom(
      this.entityClient.send(MESSAGE_PATTERNS.ENTITY_DELETE, {
        tenantId: user.tenantId,
        id,
      }),
    );
  }

  @Put(':id/variants')
  async setVariants(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @ZodBody(SetEntityVariantsSchema) dto: SetEntityVariantsDto,
  ) {
    return firstValueFrom(
      this.entityClient.send(MESSAGE_PATTERNS.ENTITY_SET_VARIANTS, {
        tenantId: user.tenantId,
        entityId: id,
        variantIds: dto.variantIds,
      }),
    );
  }
}
