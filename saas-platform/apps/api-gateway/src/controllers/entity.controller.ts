import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Inject,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { firstValueFrom } from 'rxjs';
import {
  SERVICES,
  MESSAGE_PATTERNS,
  CreateEntityDto,
  UpdateEntityDto,
  ReorderEntitiesDto,
  BulkImportEntitiesDto,
  SetEntityVariantsDto,
} from '@app/shared';
import type { AuthenticatedUser } from '@app/shared';
import { CurrentUser } from '../decorators/current-user.decorator';
import { ZodQuery } from '../decorators/zod.decorator';
import {
  TreeQuerySchema,
} from '@app/shared';
import type {
  TreeQuery,
} from '@app/shared';

@Controller('entities')
export class EntityController {
  constructor(
    @Inject(SERVICES.ENTITY) private readonly entityClient: ClientProxy,
  ) {}

  @Post()
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateEntityDto,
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
    @Body() dto: BulkImportEntitiesDto,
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
    @Body() dto: ReorderEntitiesDto,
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
    @Body() dto: ReorderEntitiesDto,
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
    @Body() dto: UpdateEntityDto,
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
    @Body() dto: SetEntityVariantsDto,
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

