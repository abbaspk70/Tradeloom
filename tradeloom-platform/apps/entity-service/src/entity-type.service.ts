import {
  Injectable,
  NotFoundException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import {
  PrismaService,
  capped,
  MAX_LIST_RESULTS,
  refuseDeleteInUse,
  EventBusService,
} from '@app/shared';
import type { CreateEntityTypeDto, UpdateEntityTypeDto } from '@app/shared';
import { EntityType } from '@prisma/client';

@Injectable()
export class EntityTypeService {
  private readonly logger = new Logger(EntityTypeService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly eventBus: EventBusService,
  ) {}

  private async getNextPosition(tenantId: string): Promise<number> {
    const maxType = await this.prisma.entityType.findFirst({
      where: { tenantId },
      orderBy: { position: 'desc' },
      select: { position: true },
    });
    return (maxType?.position ?? -1) + 1;
  }

  async create(
    tenantId: string,
    dto: CreateEntityTypeDto,
  ): Promise<EntityType> {
    // Check if key already exists for this tenant
    const existing = await this.prisma.entityType.findUnique({
      where: { tenantId_key: { tenantId, key: dto.key } },
    });

    if (existing) {
      throw new ConflictException(
        `Entity type with key '${dto.key}' already exists`,
      );
    }

    const position = dto.position ?? (await this.getNextPosition(tenantId));

    return this.prisma.entityType.create({
      data: {
        key: dto.key,
        label: dto.label,
        description: dto.description,
        position,
        tenantId,
      },
    });
  }

  async findAll(tenantId: string): Promise<EntityType[]> {
    return capped(
      await this.prisma.entityType.findMany({
        where: { tenantId },
        orderBy: { position: 'desc' },
        take: MAX_LIST_RESULTS,
      }),
      'entity-type.findAll',
    );
  }

  async findOne(tenantId: string, id: string): Promise<EntityType> {
    const entityType = await this.prisma.entityType.findFirst({
      where: { id, tenantId },
    });

    if (!entityType) {
      throw new NotFoundException(`Entity type with ID '${id}' not found`);
    }

    return entityType;
  }

  async findByKey(tenantId: string, key: string): Promise<EntityType | null> {
    return this.prisma.entityType.findUnique({
      where: { tenantId_key: { tenantId, key } },
    });
  }

  async update(
    tenantId: string,
    id: string,
    dto: UpdateEntityTypeDto,
  ): Promise<EntityType> {
    const before = await this.findOne(tenantId, id);

    // Check for key uniqueness if updating key
    if (dto.key) {
      const existing = await this.prisma.entityType.findFirst({
        where: { tenantId, key: dto.key, NOT: { id } },
      });
      if (existing) {
        throw new ConflictException(
          `Entity type with key '${dto.key}' already exists`,
        );
      }
    }

    const updated = await this.prisma.entityType.update({
      where: { id },
      data: {
        key: dto.key,
        label: dto.label,
        description: dto.description,
        position: dto.position,
      },
    });
    // Entities of this type, and their nodes and services, send its key
    await this.eventBus.publishLookupChange(
      tenantId,
      'entityType',
      before,
      updated,
    );
    return updated;
  }

  async reorder(tenantId: string, typeIds: string[]): Promise<EntityType[]> {
    const totalItems = typeIds.length;
    await Promise.all(
      typeIds.map((id, index) =>
        this.prisma.entityType.updateMany({
          where: { id, tenantId },
          data: { position: totalItems - 1 - index },
        }),
      ),
    );

    return this.findAll(tenantId);
  }

  async delete(tenantId: string, id: string): Promise<{ success: boolean }> {
    await this.findOne(tenantId, id);
    refuseDeleteInUse(
      await this.prisma.entity.count({ where: { tenantId, entityTypeId: id } }),
      'entity type',
      ['entity', 'entities'],
    );
    await this.prisma.entityType.delete({ where: { id } });
    return { success: true };
  }
}
